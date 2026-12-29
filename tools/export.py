"""Recreate the API schemas for this build."""
from pathlib import Path
import sys,json
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from server.app import app
from server.review import Stance
for name,value in [('openapi',app.openapi()),('stance.schema',Stance.model_json_schema())]:
    Path('docs').mkdir(exist_ok=True)
    (Path('docs')/(name+'.json')).write_text(json.dumps(value,indent=2),encoding='utf8')
