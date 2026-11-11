from collections.abc import Iterator

from fastapi import Request
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.schema import CreateColumn


class Base(DeclarativeBase):
    pass


def build_session_factory(database_url: str) -> sessionmaker[Session]:
    engine = create_engine(database_url, connect_args={"check_same_thread": False})
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


@event.listens_for(Engine, "connect")
def _enable_sqlite_foreign_keys(dbapi_connection, _record) -> None:
    # SQLite는 기본적으로 외래키 검사를 하지 않으므로 연결마다 켠다.
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


def init_schema(engine: Engine) -> None:
    """없는 테이블을 만들고, 이미 있는 테이블에는 모델에 새로 생긴 열만 더한다.

    create_all은 기존 테이블을 고치지 않으므로, 열을 추가한 뒤에도 예전 DB 파일을 그대로 쓸 수 있도록
    빠진 열을 ALTER TABLE ... ADD COLUMN으로 채운다. 기존 열의 형식이나 NULL 허용 여부는 바꾸지 않는다.
    """
    existing_tables = set(inspect(engine).get_table_names())
    Base.metadata.create_all(engine)
    inspector = inspect(engine)
    with engine.begin() as conn:
        for table in Base.metadata.sorted_tables:
            if table.name not in existing_tables:
                continue
            present = {c["name"] for c in inspector.get_columns(table.name)}
            for column in table.columns:
                if column.name in present:
                    continue
                # NOT NULL 열은 server_default가 있어야 기존 행을 채울 수 있다.
                ddl = CreateColumn(column).compile(dialect=engine.dialect)
                conn.execute(text(f"ALTER TABLE {table.name} ADD COLUMN {ddl}"))


def get_db(request: Request) -> Iterator[Session]:
    session: Session = request.app.state.session_factory()
    try:
        yield session
    finally:
        session.close()
