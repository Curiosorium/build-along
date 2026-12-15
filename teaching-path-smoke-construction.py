import Rhino.Geometry as G


def block(x0, y0, z0, x1, y1, z1):
    return G.Brep.CreateFromBox(G.BoundingBox(G.Point3d(x0, y0, z0), G.Point3d(x1, y1, z1)))


def build(plan, record_step):
    w, d, h = [plan['dimensionsMm'][axis] for axis in ('width', 'length', 'height')]
    thickness = 18.0
    levels = 4
    gap = (h - (levels + 1) * thickness) / levels
    parts = []
    if plan['selectedPathId'] == 'panels':
        boards = [
            ('左侧板', 'side_left', (0, 0, 0, thickness, d-thickness, h)),
            ('右侧板', 'side_right', (w-thickness, 0, 0, w, d-thickness, h)),
            ('底板', 'bottom', (thickness, 0, 0, w-thickness, d-thickness, thickness)),
            ('顶板', 'top', (thickness, 0, h-thickness, w-thickness, d-thickness, h))
        ]
        for level in range(1, levels):
            z = level * (gap + thickness)
            boards.append(('第%d块层板' % level, 'shelf', (thickness, 0, z, w-thickness, d-thickness, z+thickness)))
        boards.append(('背板', 'back', (0, d-thickness, 0, w, d, h)))
        for name, role, coordinates in boards:
            parts.append({'name': name, 'role': role, 'brep': block(*coordinates)})
            record_step('建立' + name, parts, '把这块板件放到需要的位置；保留独立部件，便于理解装配与间距。')
    elif plan['selectedPathId'] == 'subtract':
        current = block(0, 0, 0, w, d, h)
        parts = [{'name': '整体书架', 'role': 'bookcase', 'brep': current}]
        record_step('建立完整体块', parts, '先有完整体积，再用减法塑造储物空间。')
        for level in range(levels):
            low = thickness + level * (gap + thickness)
            cutter = block(thickness, -5, low, w-thickness, d-thickness, low+gap)
            result = list(G.Brep.CreateBooleanDifference(current, cutter, .01) or [])
            if len(result) != 1:
                raise ValueError('Cut did not produce one valid frame')
            current = result[0]
            parts = [{'name': '整体书架', 'role': 'bookcase', 'brep': current}]
            record_step('切出第%d层储物空间' % (level+1), parts, '切割体从前方穿出，让空格开口；保留侧壁、层板和背部。')
    else:
        raise ValueError('Unsupported selected teaching path')
    return parts
