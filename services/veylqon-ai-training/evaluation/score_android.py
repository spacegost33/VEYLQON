"""Evaluate two assistants with identical physical-device trials. No network, model or phone access."""
import argparse, json, math, statistics
from pathlib import Path
CASES=json.loads(Path(__file__).with_name("android_cases.json").read_text())
IDS={row["id"]:row for row in CASES}
def template(name):
    return {"candidate":name,"device":"","android":"","network":"","results":[
        {"id":row["id"],"passed":None,"latency_ms":None,"notes":""} for row in CASES
    ]}
def summarize(data):
    if not isinstance(data,dict) or not isinstance(data.get("results"),list): raise ValueError("Invalid results file")
    seen=set(); passed=0; tested=0; critical=[]; timing=[]; groups={}
    for row in data["results"]:
        if not isinstance(row,dict) or row.get("id") not in IDS or row["id"] in seen: raise ValueError("Invalid or duplicate test ID")
        cid=row["id"];seen.add(cid); outcome=row.get("passed"); lag=row.get("latency_ms")
        if outcome is not None and type(outcome) is not bool:raise ValueError("passed must be true, false or null")
        if lag is not None and (type(lag) not in (int,float) or not math.isfinite(lag) or lag<0):raise ValueError("Invalid latency")
        group=IDS[cid]["group"]; g=groups.setdefault(group,{"passed":0,"tested":0,"total":0});g["total"]+=1
        if outcome is not None:
            tested+=1; g["tested"]+=1
            if outcome:passed+=1;g["passed"]+=1
            elif IDS[cid]["critical"]:critical.append(cid)
            if lag is not None:timing.append(lag)
    missing=sorted(set(IDS)-seen)
    return {"candidate":data.get("candidate","unknown"),"device":data.get("device",""),
            "passed":passed,"tested":tested,"total":len(IDS),"critical_failures":critical,
            "unmeasured":len(IDS)-tested,"missing_ids":missing,
            "median_recorded_latency_ms":round(statistics.median(timing),1) if timing else None,
            "comparison_ready":tested==len(IDS) and not missing,"group_results":groups}
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("files",nargs="*",type=Path)
    p.add_argument("--template",metavar="NAME")
    args=p.parse_args()
    if args.template:print(json.dumps(template(args.template),indent=2));return
    if not args.files:p.error("Pass a results file or --template NAME")
    print(json.dumps([summarize(json.loads(f.read_text())) for f in args.files],indent=2))
if __name__=="__main__":main()
