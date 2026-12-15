# step 1 : load database from url
from dotenv import load_dotenv
import os
load_dotenv()
DATABASE_URL = os.getenv("DATABASE_URL")

# step 2 : create the engine
from sqlalchemy import create_engine,text,Column,String,Integer,Float
engine = create_engine(DATABASE_URL)
with engine.connect() as conn:
    version = conn.execute(text("SELECT version()")).scalar()
    print(f"connected to {version}")
 
 
 # step 3 : create session local and base
 
from sqlalchemy.orm import DeclarativeBase, sessionmaker
SessionLocal = sessionmaker(bind=engine)

class Base(DeclarativeBase):
    pass

# part 4 : create student DB table
class StudentDB(Base):
    __tablename__ = "student_records"
    id      = Column(Integer, primary_key=True)
    name    = Column(String(50), nullable=False)
    age     = Column(Integer, nullable=False)
    gpa   = Column(Float, nullable=False)
    email   = Column(String, unique=True, nullable=False)  


Base.metadata.create_all(bind=engine)
print("table_ready")

# step 5 : pydantic scemas for student_create and student_update
from pydantic import BaseModel,Field,EmailStr,field_validator,computed_field,ConfigDict

class StudentCreate(BaseModel):
    id : int = Field(...)
    age : int = Field(...)
    gpa : float = Field(...,gt=0.00,le=10.00)
    email : EmailStr
    name : str = Field(...,min_length = 2,max_length = 50)
    
    @field_validator("name")
    @classmethod
    
    def check_name(cls,value):
        if not value.replace(" ","").isalpha():
            raise ValueError("name must be only letters")
        return value.title()
    
    
class StudentUpdate(BaseModel): #Pydantic Model
    name    : str | None = Field(None, min_length=2, max_length=50)
    age     : int | None = Field(None, gt=0, le=100)
    gpa   : float | None = Field(None, ge=0.00, le=10.00)
    email   : EmailStr | None = None

    @field_validator("name")
    @classmethod
    def check_name(cls, value):
        if value is None:
            return value
        if not value.replace(" ", "").isalpha():
            raise ValueError("Name must contain only letters and spaces")
        return value.title()
    
    
#step 6 : pydantic schemas for output
# we are using StudentCreate and not BaseModel
class StudentResponse(StudentCreate ):
    model_config = ConfigDict(from_attributes = True)
    #converts the dictionary to a object
    #Pydantic BaseModel.model_validate(obj) expects a dict or mapping (obj["gpa"]).
    #Your StudentDB rows are SQLAlchemy ORM objects where fields live as attributes (student.gpa), not dictionary keys.
    #from_attributes=True tells Pydantic to read attributes (getattr(obj, "gpa")) off the object.
    
    @computed_field
    @property
    def grade(self) -> str:
        if self.gpa >= 9.0:
            return "A"
        elif self.gpa >= 8.0:
            return "B"
        elif self.gpa >= 7.0:
            return "C"
        elif self.gpa >= 6.0:
            return "D"
        else:
            return "F"
    





# step 7 : create the dp sesssion
def get_db():
    db = SessionLocal()
    try :
        yield db
    finally:
        db.close()
        

#step 8 : creater the fastapi app

from fastapi import FastAPI,Path,Depends,Query,HTTPException
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import IntegrityError
app = FastAPI()

from fastapi.middleware.cors import CORSMiddleware
app.add_middleware(
     CORSMiddleware,
     allow_origins = ["*"],
     allow_methods = ["*"],
     allow_headers = ["*"],
)
#step 9 : create get endpoint
from sqlalchemy.orm import Session


# to get the grades shown as well, we will use response model
""" response model shows the response
 so the way you want to show the response is defiened by
 response model """
 
@app.get("/student/{student_id}", response_model=StudentResponse)
def get_student(
    student_id : int = Path(...),
    db : Session = Depends(get_db)
):
    student = db.get(StudentDB,student_id) # this is same as writing the sql query (SELECT ... FROM ... WHERE id == 01)
    if student is None :
        raise HTTPException(status_code = 404)
    return student


# part 10 : post - create a student

@app.post("/CreateStudent",response_model = StudentResponse, status_code = 201)
def create_student(student : StudentCreate,
                  db : Session = Depends(get_db)):
    if(db.get(StudentDB,student.id)):
        raise HTTPException(status_code = 400, detail = f"student already exists")
    
    new_student = StudentDB(**student.model_dump())
    db.add(new_student)
    
    try : 
        db.commit()
    except IntegrityError:
        raise HTTPException(status_code = 400, detail = f"email is used by another student")
    
    db.refresh(new_student)
    return new_student


@app.put("/UpadateStudent/{student_id}",response_model = StudentResponse,status_code = 201,tags = ["put routes"])
def update_student(student : StudentUpdate,
                   student_id : int = Path(...),
                   db : Session = Depends(get_db)):
    if not db.get(StudentDB,student_id):
        raise HTTPException(status_code = 400, detail = f"student does not exists")
    
    existing = db.get(StudentDB,student_id)
    new_student = student.model_dump(exclude_unset=True)
    
    for key,value in new_student.items():
        if value is not None:
            setattr(existing, key, value)
    
    try : 
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code = 400, detail = f"email is used by another student")
        
    db.refresh(existing)
    return existing

@app.delete("/DeleteStudent/{student_id}")
def delete_student(student_id : int = Path(...),
                   db : Session = Depends(get_db)):
    student = db.get(StudentDB,student_id)
    if student is None :
        raise HTTPException(status_code = 404)
    
    db.delete(student)
    db.commit()
    return {"student deleted"}


SORT_ORDER = ["asc","desc"]
SORT_FIELDS = ["name","gpa"]
from sqlalchemy import func

@app.get("/students")
def get_all(
    age : str | None = Query(None),
    sort_by : str | None = Query(None),
    order : str = Query("asc"),
    page : int = Query(1,ge = 1),
    limit : int = Query(2,ge = 1, le = 100),
    db : Session = Depends(get_db)
):
    if(sort_by is not None and sort_by not in SORT_FIELDS):
        raise HTTPException(status_code = 400)
    if(order not in SORT_ORDER):
        raise HTTPException(status_code = 400)
    
    
    query = db.query(StudentDB) #SELECT * FROM student_records
    
    if age :
        query = query.filter(StudentDB.age == age) 
         #WHERE -> SELECT * FROM student_records WHERE age == 20;
    
    total_students = query.count()
    
    if sort_by:
        column = getattr(StudentDB,sort_by)
        
        if(order == "desc"):
            query = query.order_by(column.desc())
        else :
            query = query.order_by(column.asc())
        
    else:
        query = query.order_by(StudentDB.id)
        
    start = (page-1) * limit #page=2,limit=2 -> start = 2
    students = query.offset(start).limit(limit).all()
    #offset = shruwat se "start" number of records chord do
    #uske baad "limit" number ke records lelo

    return {
        "page" : page,
        "limit" : limit,
        "total_students": total_students,
        "students" : students
    }


FRONTEND_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "frontend")
app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")