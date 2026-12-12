"""Exercise actual production distance shaders, including conservative optical clearance."""
import math
import numpy as np


class JumpFloodFixture:
    def __init__(self, w, h, ns):
        self.ns, self.w, self.h = ns, w, h
        self.sites = [ns['target'](w, h, 0x8814, False) for _ in range(2)]  # RGBA32F
        self.output = ns['target'](w, h, 0x8814, False)  # RGBA for portable ES readPixels
        for key in ['jfa_seed', 'jfa_flood', 'jfa_distance']:
            if key not in ns['programs']:
                ns['programs'][key] = ns['program'](key)

    def update(self, meta):
        draw = self.ns['drawp']
        a, b = self.sites
        draw('jfa_seed', a, {'u_lightMetaTex': meta})
        for level in reversed(range(math.ceil(math.log2(max(self.w, self.h))))):
            draw('jfa_flood', b, {'u_sites': a[1]}, u_stride=1 << level)
            a, b = b, a
        self.raw_candidates = a
        draw('jfa_distance', self.output, {'u_sites': a[1]})
        return self.output[1]

    def close(self):
        self.ns['delfbo']([*self.sites, self.output])


def exact_oracle(ns):
    rng = np.random.default_rng(0x7b)
    samples = []
    for w, h, count in [(71, 57, 1), (99, 65, 17), (97, 83, 79), (113, 53, 0), (1, 1, 1), (53, 45, 22)]:
        mask = np.zeros((h, w, 4), np.uint8)
        if (w, h) == (53, 45):
            # This seed contains an ordinary 2D-JFA Voronoi miss (before exact correction).
            idx = np.random.default_rng(1).choice(h * w, count, replace=False)
        else:
            idx = rng.choice(h * w, count, replace=False)
        mask.reshape(-1, 4)[idx, 3] = rng.integers(201, 256, count)
        if w > 1:
            mask[h // 2, w // 2, 3] = 200  # exactly on the transmissive side
            mask[h // 3, w // 3, 0] = 31  # an emitter in air must never be skipped
        x, y = np.meshgrid(np.arange(w), np.arange(h))
        maxerr = []
        raw_error = None
        f = JumpFloodFixture(w, h, ns)
        m = ns['texture'](mask)
        f.update(m)
        values = np.flipud(ns['read'](f.output))
        for channel, selected in enumerate((mask[:, :, 3] > 200, np.any(mask > 0, axis=2))):
            oracle = np.full((h, w), w*w+h*h if channel == 0 else 48**2)
            for j, i in np.argwhere(selected):
                oracle = np.minimum(oracle, (x-i)**2+(y-j)**2)
            if channel == 0 and count:
                candidates = np.flipud(ns['read'](f.raw_candidates))[:, :, :2]
                estimated = np.hypot(x - candidates[:, :, 0], y - candidates[:, :, 1])
                raw_error = float(np.max(estimated - np.sqrt(oracle)))
            delta = np.max(np.abs(values[:, :, channel] - np.sqrt(oracle)))
            assert delta < 1e-5, ('distance discrepancy', w, h, channel, delta)
            maxerr.append(float(delta))
        ns['deltex'](m)
        f.close()
        if (w, h) == (53, 45):
            assert raw_error > .1, ('adversarial JFA fixture did not exercise refinement', raw_error)
        samples.append(dict(viewport=[w, h], opaqueSeeds=int(np.count_nonzero(mask[:, :, 3] > 200)),
                            rawJfaWallOverestimatePx=raw_error, maxDistanceErrorPx=maxerr))
    return samples


def compare_tracing(ns):
    """Check the complete RC result, not only distances. Tiny sources have zero opacity."""
    w, h = 113, 73
    mask = np.zeros((h, w, 4), np.uint8)
    mask[17:44, 13:15, :3] = [240, 129, 16]
    mask[3*h//4, 45:49, :3] = [20, 200, 85]
    mask[h//2:, 34:38, 3] = 24  # mist
    mask[h//2:, 45:47, 3] = 28  # refractive crystal
    mask[20:, 84, 3] = 255
    m = ns['texture'](mask)
    fields = []
    for jfa in [False, True]:
        graph = ns['Graph'](w, h, jfa=jfa)
        fields.append(ns['read'](graph.render(m))[:, :, :3])
        graph.close()
    ns['deltex'](m)
    delta = np.abs(fields[0]-fields[1])
    metrics = dict(viewport=[w, h], meanAbsoluteLinearError=float(delta.mean()),
                   p99AbsoluteLinearError=float(np.quantile(delta, .99)),
                   maxAbsoluteLinearError=float(delta.max()), peakReference=float(fields[0].max()))
    assert metrics['peakReference'] > .5, metrics
    assert metrics['meanAbsoluteLinearError'] < .0002, metrics
    assert metrics['p99AbsoluteLinearError'] < .001, metrics
    return metrics
