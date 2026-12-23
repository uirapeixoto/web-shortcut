#!/usr/bin/env bash
#
# start.sh — Inicia backend e frontend em background
#
# Uso:
#   ./start.sh          inicia a aplicação
#   ./start.sh stop     encerra a aplicação
#   ./start.sh status   mostra o status dos processos
#   ./start.sh logs      exibe os últimos logs (tail -f)
#   ./start.sh restart  reinicia a aplicação
#
set -euo pipefail

# ── Configurações ────────────────────────────────────
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$PROJECT_DIR/backend"
FRONTEND_DIR="$PROJECT_DIR/frontend"
LOG_DIR="$PROJECT_DIR/logs"
PID_DIR="$PROJECT_DIR/.run"

BACKEND_PID_FILE="$PID_DIR/backend.pid"
FRONTEND_PID_FILE="$PID_DIR/frontend.pid"
BACKEND_LOG="$LOG_DIR/backend.log"
FRONTEND_LOG="$LOG_DIR/frontend.log"

BACKEND_PORT_DEFAULT=8001
FRONTEND_PORT_DEFAULT=5173
PORT_FILE="$PID_DIR/ports.env"

# ── Helpers ───────────────────────────────────────────
mkdir -p "$LOG_DIR" "$PID_DIR"

c_reset() { printf '\033[0m'; }
c_green() { printf '\033[32m'; }
c_red()   { printf '\033[31m'; }
c_yellow(){ printf '\033[33m'; }
c_cyan()  { printf '\033[36m'; }
c_bold()  { printf '\033[1m'; }

info()  { printf "%s● %s%s\n" "$(c_cyan)" "$1" "$(c_reset)"; }
ok()    { printf "%s✓ %s%s\n" "$(c_green)" "$1" "$(c_reset)"; }
warn()  { printf "%s⚠ %s%s\n" "$(c_yellow)" "$1" "$(c_reset)"; }
error() { printf "%s✗ %s%s\n" "$(c_red)" "$1" "$(c_reset)"; }

is_running() {
    local pid_file="$1"
    [[ -f "$pid_file" ]] || return 1
    local pid
    pid="$(cat "$pid_file")"
    [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null
}

get_pid() { cat "$1" 2>/dev/null || echo ""; }

# Verifica se uma porta TCP está livre em localhost
port_is_free() {
    local port="$1"
    if command -v ss >/dev/null 2>&1; then
        ! ss -ltn "( sport = :$port )" 2>/dev/null | grep -q ":$port"
    elif command -v lsof >/dev/null 2>&1; then
        ! lsof -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1
    else
        ! (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null
    fi
}

# Encontra a primeira porta livre a partir de $1, pulando $2 (porta reservada pelo outro serviço, se houver)
find_free_port() {
    local port="$1" skip="${2:-}"
    while ! port_is_free "$port" || [[ "$port" == "$skip" ]]; do
        ((port++))
    done
    echo "$port"
}

# ── Resolução de portas ───────────────────────────────
# Decide a porta de um serviço: se ele já está rodando, mantém a porta salva
# anteriormente; senão, usa o padrão se estiver livre ou acha a próxima livre.
resolve_port_for() {
    local pid_file="$1" default_port="$2" saved_port="$3" skip="${4:-}"
    if is_running "$pid_file"; then
        # Já rodando: usa a porta salva se houver, senão assume que é a porta padrão
        echo "${saved_port:-$default_port}"
        return
    fi
    if port_is_free "$default_port" && [[ "$default_port" != "$skip" ]]; then
        echo "$default_port"
        return
    fi
    warn "Porta $default_port em uso — procurando porta livre..." >&2
    find_free_port "$default_port" "$skip"
}

resolve_ports() {
    load_ports  # popula BACKEND_PORT/FRONTEND_PORT com os valores salvos, se houver

    BACKEND_PORT="$(resolve_port_for "$BACKEND_PID_FILE" "$BACKEND_PORT_DEFAULT" "${BACKEND_PORT:-}")"
    FRONTEND_PORT="$(resolve_port_for "$FRONTEND_PID_FILE" "$FRONTEND_PORT_DEFAULT" "${FRONTEND_PORT:-}" "$BACKEND_PORT")"

    printf 'BACKEND_PORT=%s\nFRONTEND_PORT=%s\n' "$BACKEND_PORT" "$FRONTEND_PORT" > "$PORT_FILE"
}

load_ports() {
    if [[ -f "$PORT_FILE" ]]; then
        # shellcheck disable=SC1090
        source "$PORT_FILE"
    else
        BACKEND_PORT="$BACKEND_PORT_DEFAULT"
        FRONTEND_PORT="$FRONTEND_PORT_DEFAULT"
    fi
}

# ── Backend ──────────────────────────────────────────
start_backend() {
    if is_running "$BACKEND_PID_FILE"; then
        warn "Backend já está rodando (PID $(get_pid "$BACKEND_PID_FILE"))"
        return 0
    fi

    info "Iniciando backend (FastAPI :$BACKEND_PORT)..."

    # Usa venv se existir, senão python3
    local python_bin="$BACKEND_DIR/.venv/bin/python"
    if [[ ! -x "$python_bin" ]]; then
        warn "venv não encontrado — usando python3 do sistema"
        python_bin="python3"
    fi

    # Verifica dependências mínimas
    if ! "$python_bin" -c "import fastapi" 2>/dev/null; then
        warn "Dependências do backend não encontradas. Instalando..."
        if [[ -f "$BACKEND_DIR/requirements.txt" ]]; then
            "$python_bin" -m pip install -r "$BACKEND_DIR/requirements.txt" \
                >"$BACKEND_LOG" 2>&1 || {
                error "Falha ao instalar dependências do backend"
                return 1
            }
        fi
    fi

    cd "$BACKEND_DIR"
    nohup "$python_bin" -m uvicorn app:app --reload --host 0.0.0.0 --port "$BACKEND_PORT" \
        >"$BACKEND_LOG" 2>&1 &
    echo $! > "$BACKEND_PID_FILE"
    cd "$PROJECT_DIR"

    # Aguarda o backend responder
    local tries=0
    while ! curl -sf "http://localhost:$BACKEND_PORT/docs" >/dev/null 2>&1; do
        sleep 1
        ((tries++)) || true
        if ((tries >= 30)); then
            error "Backend não respondeu em 30s — verifique $BACKEND_LOG"
            return 1
        fi
    done

    ok "Backend rodando (PID $(get_pid "$BACKEND_PID_FILE")) → http://localhost:$BACKEND_PORT"
}

# ── Frontend ─────────────────────────────────────────
start_frontend() {
    if is_running "$FRONTEND_PID_FILE"; then
        warn "Frontend já está rodando (PID $(get_pid "$FRONTEND_PID_FILE"))"
        return 0
    fi

    info "Iniciando frontend (Vite :$FRONTEND_PORT)..."

    # Instala node_modules se necessário
    if [[ ! -d "$FRONTEND_DIR/node_modules" ]]; then
        warn "node_modules não encontrado — executando npm install..."
        cd "$FRONTEND_DIR"
        npm install >>"$FRONTEND_LOG" 2>&1 || {
            error "Falha ao instalar dependências do frontend"
            cd "$PROJECT_DIR"
            return 1
        }
        cd "$PROJECT_DIR"
    fi

    cd "$FRONTEND_DIR"
    VITE_BACKEND_PORT="$BACKEND_PORT" VITE_FRONTEND_PORT="$FRONTEND_PORT" \
        nohup npm run dev -- --port "$FRONTEND_PORT" >"$FRONTEND_LOG" 2>&1 &
    echo $! > "$FRONTEND_PID_FILE"
    cd "$PROJECT_DIR"

    # Aguarda o frontend responder
    local tries=0
    while ! curl -sf "http://localhost:$FRONTEND_PORT" >/dev/null 2>&1; do
        sleep 1
        ((tries++)) || true
        if ((tries >= 30)); then
            error "Frontend não respondeu em 30s — verifique $FRONTEND_LOG"
            return 1
        fi
    done

    ok "Frontend rodando (PID $(get_pid "$FRONTEND_PID_FILE")) → http://localhost:$FRONTEND_PORT"
}

# ── Stop ─────────────────────────────────────────────
stop_process() {
    local pid_file="$1" name="$2"
    if is_running "$pid_file"; then
        local pid
        pid="$(get_pid "$pid_file")"
        info "Encerrando $name (PID $pid)..."
        # Tenta graceful, depois SIGKILL
        kill "$pid" 2>/dev/null || true
        local tries=0
        while kill -0 "$pid" 2>/dev/null; do
            sleep 0.5
            ((tries++)) || true
            if ((tries >= 20)); then
                warn "Forçando encerramento (SIGKILL)..."
                kill -9 "$pid" 2>/dev/null || true
                break
            fi
        done
        rm -f "$pid_file"
        ok "$name encerrado"
    else
        rm -f "$pid_file"
        warn "$name não estava rodando"
    fi
}

# ── Comandos ─────────────────────────────────────────
cmd_start() {
    printf "%s\n╔══ Web Shortcut Manager ══╗%s\n" "$(c_bold)"
    resolve_ports
    start_backend
    start_frontend
    printf "╚══════════════════════════╝\n\n"
    ok "Aplicação pronta!"
    printf "  Frontend:  http://localhost:%s\n" "$FRONTEND_PORT"
    printf "  Backend:   http://localhost:%s/docs\n\n" "$BACKEND_PORT"
}

cmd_stop() {
    load_ports
    stop_process "$FRONTEND_PID_FILE" "Frontend"
    stop_process "$BACKEND_PID_FILE"  "Backend"
    rm -f "$PORT_FILE"
    ok "Aplicação encerrada"
}

cmd_status() {
    load_ports
    printf "%s\n╔══ Status ══╗%s\n" "$(c_bold)"
    if is_running "$BACKEND_PID_FILE"; then
        ok "Backend  → PID $(get_pid "$BACKEND_PID_FILE")  http://localhost:$BACKEND_PORT"
    else
        error "Backend  → parado"
    fi
    if is_running "$FRONTEND_PID_FILE"; then
        ok "Frontend → PID $(get_pid "$FRONTEND_PID_FILE")  http://localhost:$FRONTEND_PORT"
    else
        error "Frontend → parado"
    fi
    printf "╚═══════════╝\n"
}

cmd_logs() {
    load_ports
    info "Exibindo logs (Ctrl+C para sair)..."
    tail -f "$BACKEND_LOG" "$FRONTEND_LOG" 2>/dev/null || {
        error "Nenhum log encontrado. A aplicação foi iniciada?"
    }
}

cmd_restart() {
    cmd_stop
    sleep 1
    cmd_start
}

# ── Main ─────────────────────────────────────────────
main() {
    local cmd="${1:-start}"
    case "$cmd" in
        start)   cmd_start   ;;
        stop)    cmd_stop    ;;
        status)  cmd_status  ;;
        logs)    cmd_logs    ;;
        restart) cmd_restart ;;
        *)
            cat <<EOF
Uso: $0 {start|stop|status|logs|restart}

  start    Inicia backend e frontend em background (padrão)
  stop     Encerra ambos os processos
  status   Mostra o status atual
  logs     Exibe os logs em tempo real (tail -f)
  restart  Reinicia a aplicação
EOF
            exit 1
            ;;
    esac
}

main "$@"
