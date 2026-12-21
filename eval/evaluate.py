"""usage: python evaluate.py pred.csv truth.csv  (列: t,eye,yaw,pitch / 角度は度、カメラ座標系)"""
import csv, math, sys

def load(path):
    with open(path, newline="") as f:
        return {(round(float(r["t"]), 2), r["eye"]): (math.radians(float(r["yaw"])), math.radians(float(r["pitch"]))) for r in csv.DictReader(f)}

def vec(yaw, pitch):
    return (math.sin(yaw) * math.cos(pitch), math.sin(pitch), math.cos(yaw) * math.cos(pitch))

pred, truth = load(sys.argv[1]), load(sys.argv[2])
errors = [math.degrees(math.acos(max(-1, min(1, sum(a * b for a, b in zip(vec(*pred[k]), vec(*truth[k])))))))
          for k in truth if k in pred]
print(f"tracking success: {len(errors) / max(1, len(truth)):.1%}")
if errors:
    print(f"mean angular error: {sum(errors) / len(errors):.2f} deg (n={len(errors)})")
