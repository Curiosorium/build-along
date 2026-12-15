import Rhino.Geometry as G


def repair_step(breps, tolerance, iteration):
    shells = list(G.Brep.JoinBreps(breps, tolerance) or breps)
    record_step('接合原有曲面', shells, '先把能连接的曲面接合，保留原有外壳。')
    result = []
    for shell in shells:
        if shell.IsSolid:
            result.append(shell)
            continue
        edges = shell.DuplicateNakedEdgeCurves(True, True)
        loops = list(G.Curve.JoinCurves(edges, tolerance))
        if len(loops) != 1:
            raise ValueError('本测试需要一个闭合开口')
        curve = loops[0]
        if curve.TryGetPlane(tolerance)[0]:
            patches = list(G.Brep.CreatePlanarBreps(curve, tolerance) or [])
        else:
            ok, poly = curve.TryGetPolyline()
            if not ok:
                raise ValueError('需要折线边界')
            points = list(poly)[:-1]
            options = []
            for i in range(len(points)):
                for j in range(i + 2, len(points)):
                    if i == 0 and j == len(points) - 1:
                        continue
                    groups = [points[i:j + 1], points[j:] + points[:i + 1]]
                    rings = [G.PolylineCurve(group + [group[0]]) for group in groups]
                    if all(ring.TryGetPlane(tolerance)[0] for ring in rings):
                        options.append(rings)
            if not options:
                raise ValueError('不能找到共面子环')
            patches = []
            for ring in options[0]:
                patches.extend(list(G.Brep.CreatePlanarBreps(ring, tolerance) or []))
                record_step('补上第%d块面' % len(patches), [shell] + patches,
                            '给一个共面的闭合子环补面；多块补面的法线方向可以不同，保留原来的折角。')
        joined = list(G.Brep.JoinBreps([shell] + patches, tolerance) or [])
        record_step('接合补面与外壳', joined, '接合边缘后检查裸边是否归零，是否形成封闭实体。')
        result.extend(joined)
    return result
