# python will intract with postgresql without fastapi routes or endpoints

from dotenv import load_dotenv
import os
from sqlalchemy import create_engine,text,Column,String,Integer,Float
from sqlalchemy.orm import DeclarativeBase, sessionmaker
load_dotenv()
DATABASE_URL = os.getenv("DATABASE_URL")


"""
now we will create "ENGINE" 
engine : client sends json --> fastapi checks the data --> session is created by python to sql --> postgres saves the data 
"""

engine = create_engine(DATABASE_URL)

# to check if the engine is working, we are printing version
# the .connect() checks active data base connection or creates a new TCP connection
with engine.connect() as conn:
    version = conn.execute(text("SELECT version()")).scalar()
    print(f"connected to {version}")
 

"""
DeclarativeBase is the Parent class from SQLALchemy that turn a normal python class into a database table

Declarative : you declare/describe what a table looks like
Base : this is the base class, everything else is built on top of this
"""

class Base(DeclarativeBase):
    pass

class StudentDB(Base):
    __tablename__ = "student_records"
    id      = Column(Integer, primary_key=True)
    name    = Column(String(50), nullable=False)
    age     = Column(Integer, nullable=False)
    gpa   = Column(Float, nullable=False)
    email   = Column(String, unique=True, nullable=False)  


#bind=engine -> every session travels to this road
"""
Base.metadata: The collection of Table definitions gathered from all subclasses of Base (student_records, etc.).

.create_all(...): Checks PostgreSQL for tables listed in Base.metadata and creates any that don't exist yet. If student_records already exists, it leaves it alone (it does not alter existing columns when you change your class later).

bind=engine: Tells SQLAlchemy which database engine/connection to run those CREATE TABLE statements against.
"""

Base.metadata.create_all(bind=engine)
# print("table ready !!!")

#Step 4: Session = One Visit, Open, do work, commit, close
SessionLocal = sessionmaker(bind=engine)
db = SessionLocal()

if db.get(StudentDB,1) is None:
    db.add(StudentDB(id = 1,
                     name = "anushka",
                     age = 48,
                     gpa = 4.53,
                     email = "anushka@gmail.com"))
    db.commit()


# read the records
for s in db.query(StudentDB).all():
    print(s.id,s.name,s.gpa,s.email,s.age)
    
# now see
# UPDATE
anushka = db.get(StudentDB,1)
anushka.gpa = 8.98
db.commit()