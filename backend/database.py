from sqlalchemy import create_engine, Column, Integer, Float, String, Text, ForeignKey, text
from sqlalchemy.orm import declarative_base, sessionmaker, relationship

DATABASE_URL = "sqlite:///./data/shortcuts.db"

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(bind=engine)
Base = declarative_base()


class Category(Base):
    __tablename__ = "categories"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    icon = Column(String, default="🔗")
    color = Column(String, default="#6366f1")
    order = Column(Integer, default=0)
    shortcuts = relationship("Shortcut", back_populates="category", cascade="all, delete")


class Shortcut(Base):
    __tablename__ = "shortcuts"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    url = Column(String, nullable=False)
    description = Column(String, default="")
    icon = Column(String, default="🌐")
    color = Column(String, default="#6366f1")
    order = Column(Integer, default=0)
    category_id = Column(Integer, ForeignKey("categories.id"), nullable=False)
    category = relationship("Category", back_populates="shortcuts")


class Ebook(Base):
    __tablename__ = "ebooks"
    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False)
    author = Column(String, default="")
    filename = Column(String, nullable=False)
    original_name = Column(String, nullable=False)
    size = Column(Integer, default=0)
    created_at = Column(String, default="")
    progress = relationship("ReadingProgress", back_populates="ebook",
                            cascade="all, delete", uselist=False)


class Project(Base):
    __tablename__ = "projects"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    local_path = Column(String, nullable=False)
    description = Column(String, default="")
    created_at = Column(String, default="")


class ReadingProgress(Base):
    __tablename__ = "reading_progress"
    id         = Column(Integer, primary_key=True, index=True)
    ebook_id   = Column(Integer, ForeignKey("ebooks.id"), unique=True, nullable=False)
    cfi        = Column(String, default="")    # epubjs CFI — exact resume position
    percentage = Column(Float,  default=0.0)  # 0–100
    updated_at = Column(String, default="")
    ebook      = relationship("Ebook", back_populates="progress")


class WikiPage(Base):
    """Página da wiki de manuais. Hierárquica via parent_id; conteúdo é HTML sanitizado no cliente."""
    __tablename__ = "wiki_pages"
    id         = Column(Integer, primary_key=True, index=True)
    title      = Column(String, nullable=False)
    parent_id  = Column(Integer, ForeignKey("wiki_pages.id"), nullable=True, index=True)
    position   = Column(Integer, default=0)
    icon       = Column(String, default="")
    content    = Column(Text, default="")
    created_at = Column(String, default="")
    updated_at = Column(String, default="")


class WikiImage(Base):
    """Imagem enviada para a wiki (arquivo em upload/wiki, já redimensionado para <= 2 MB)."""
    __tablename__ = "wiki_images"
    id         = Column(Integer, primary_key=True, index=True)
    page_id    = Column(Integer, nullable=True, index=True)
    filename   = Column(String, nullable=False, unique=True, index=True)  # UUID — também é a URL
    mime       = Column(String, nullable=False)
    size       = Column(Integer, default=0)
    created_at = Column(String, default="")


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    import os
    os.makedirs("data", exist_ok=True)
    os.makedirs("upload/ebook/epub", exist_ok=True)
    os.makedirs("upload/wiki", exist_ok=True)
    Base.metadata.create_all(bind=engine)
    # Add columns introduced after initial schema
    with engine.connect() as conn:
        for col_sql in [
            "ALTER TABLE ebooks ADD COLUMN author TEXT DEFAULT ''",
        ]:
            try:
                conn.execute(text(col_sql))
                conn.commit()
            except Exception:
                pass
