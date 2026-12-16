import json
import random
import sys

import pandas as pd
import pvlib

PLACES = [
    ("Quito", -0.2201, -78.5121),
    ("Bogota", 4.711, -74.0721),
    ("Madrid", 40.4168, -3.7038),
    ("Oslo", 59.9139, 10.7522),
    ("Sydney", -33.8688, 151.2093),
    ("Anchorage", 61.2181, -149.9003),
]

rng = random.Random(7)
start = pd.Timestamp("2000-01-01", tz="UTC").value // 10**6
end = pd.Timestamp("2031-01-01", tz="UTC").value // 10**6

rows = []
while len(rows) < 120:
    name, lat, lon = rng.choice(PLACES)
    time = pd.Timestamp(rng.randrange(start, end), unit="ms", tz="UTC")
    position = pvlib.solarposition.spa_python(pd.DatetimeIndex([time]), lat, lon).iloc[0]
    if 2 < position["elevation"] < 85:
        rows.append(
            {
                "place": name,
                "time": time.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
                "lat": lat,
                "lon": lon,
                "azimuth": round(float(position["azimuth"]), 5),
                "altitude": round(float(position["elevation"]), 5),
            }
        )

json.dump(
    {"source": f"NREL SPA via pvlib {pvlib.__version__}, true altitude without refraction", "positions": rows},
    sys.stdout,
    indent=2,
)
