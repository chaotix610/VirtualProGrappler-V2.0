import json, sys, numpy as np, pairs as P, search as Sx, timeline as TL
tim = json.load(open(sys.argv[1]))["clips"]
for fid, tid in P.TARGETS:
    a, t = P.pair(tid); L = max(tim[str(fid)]["length"], tim[str(fid-1)]["length"]) + 1
    A = Sx.clock(P.frames(a["path"]), L); T = Sx.clock(P.frames(t["path"]), L)
    r = Sx.evaluate(A, T, [180], [0.0], np.arange(0, 2.51, 0.05), step=1)
    ok = [x for x in r if x[3] <= 0.02 and x[4] <= 0]
    best = max(ok, key=lambda x: x[2]) if ok else None
    print(fid, tid[:42], "L", L, "zmax", best and round(best[2], 2), "contact frames", best and best[5])
    if best:
        tl = TL.timeline(A, T, (0, 0, best[2]), 180)
        print("   ", " ".join(f"{f}:{g:+.2f}{ja[:6]}/{jt[:6]}" for f, g, ja, jt, pen in tl if g <= 0.03))
