"""Research-only one-block causal transformer with NumPy backprop; no pretrained weights."""
import math
import numpy as np


def softmax(x):
    z = np.exp(x - x.max(axis=-1, keepdims=True))
    return z / z.sum(axis=-1, keepdims=True)


def norm(x):
    centered = x - x.mean(axis=-1, keepdims=True)
    inv_std = 1.0 / np.sqrt((centered * centered).mean(axis=-1, keepdims=True) + 1e-5)
    return centered * inv_std, inv_std


def norm_backward(dy, y, inv_std):
    return inv_std * (dy - dy.mean(axis=-1, keepdims=True) - y * (dy * y).mean(axis=-1, keepdims=True))


def weight_gradient(x, dy):
    return x.reshape(-1, x.shape[-1]).T @ dy.reshape(-1, dy.shape[-1])


class Transformer:
    def __init__(self, vocab, context=48, width=32, hidden=64, seed=1340, dtype=np.float32):
        if not (258 <= vocab <= 770 and 4 <= context <= 256 and 4 <= width <= 256 and 4 <= hidden <= 1024):
            raise ValueError('invalid research transformer dimensions')
        self.config = dict(vocab=vocab, context=context, width=width, hidden=hidden)
        rng = np.random.default_rng(seed)
        def w(a, b, scale=None):
            return (rng.standard_normal((a, b)) * (scale if scale is not None else 1.0 / math.sqrt(a))).astype(dtype)
        self.weights = {
            'embed': w(vocab, width, .10), 'position': w(context, width, .03),
            'q': w(width, width), 'k': w(width, width), 'v': w(width, width), 'o': w(width, width),
            'ff1': w(width, hidden), 'b1': np.zeros(hidden, dtype=dtype),
            'ff2': w(hidden, width), 'b2': np.zeros(width, dtype=dtype),
            'lm': w(width, vocab, .02), 'bias': np.zeros(vocab, dtype=dtype),
        }
        self.m = {k: np.zeros_like(v) for k, v in self.weights.items()}
        self.s = {k: np.zeros_like(v) for k, v in self.weights.items()}
        self.step = 0

    @property
    def parameter_count(self):
        return sum(x.size for x in self.weights.values())

    def forward(self, ids, return_cache=False):
        ids = np.asarray(ids)
        if ids.ndim != 2 or not 1 <= ids.shape[1] <= self.config['context'] or ids.dtype.kind not in 'iu' or (ids < 0).any() or (ids >= self.config['vocab']).any():
            raise ValueError('invalid input token shape or ID')
        p = self.weights
        _, t = ids.shape
        x = p['embed'][ids] + p['position'][:t]
        xn, xi = norm(x)
        q, k, v = xn @ p['q'], xn @ p['k'], xn @ p['v']
        scale = self.config['width'] ** -.5
        scores = (q @ k.swapaxes(-1, -2)) * scale
        causal = np.triu(np.ones((t, t), dtype=bool), k=1)
        a = softmax(np.where(causal, -np.inf, scores))
        att = a @ v
        z = x + att @ p['o']
        zn, zi = norm(z)
        h = np.tanh(zn @ p['ff1'] + p['b1'])
        u = z + h @ p['ff2'] + p['b2']
        un, ui = norm(u)
        logits = un @ p['lm'] + p['bias']
        if not return_cache:
            return logits
        return logits, (ids, xn, xi, q, k, v, a, att, zn, zi, h, un, ui, scale)

    def loss(self, ids, targets, gradients=False):
        targets = np.asarray(targets)
        if targets.shape != ids.shape or targets.dtype.kind not in 'iu' or (targets < 0).any() or (targets >= self.config['vocab']).any():
            raise ValueError('invalid next-token targets')
        logits, cache = self.forward(ids, return_cache=True)
        # Stable cross entropy (subtract row max, use logsumexp).
        centered = logits - logits.max(axis=-1, keepdims=True)
        loss = float((np.log(np.exp(centered).sum(axis=-1)) - np.take_along_axis(centered, targets[..., None], axis=-1)[..., 0]).mean())
        accuracy = float((logits.argmax(axis=-1) == targets).mean())
        if not gradients:
            return loss, accuracy
        p = self.weights
        ids, xn, xi, q, k, v, a, att, zn, zi, h, un, ui, scale = cache
        n = targets.size
        dl = softmax(centered)
        b, t = targets.shape
        dl[np.arange(b)[:, None], np.arange(t)[None, :], targets] -= 1
        dl /= n
        g = {}
        g['lm'] = weight_gradient(un, dl)
        g['bias'] = dl.sum(axis=(0, 1))
        du = norm_backward(dl @ p['lm'].T, un, ui)
        g['ff2'] = weight_gradient(h, du)
        g['b2'] = du.sum(axis=(0, 1))
        dh = (du @ p['ff2'].T) * (1 - h * h)
        g['ff1'] = weight_gradient(zn, dh)
        g['b1'] = dh.sum(axis=(0, 1))
        dz = du + norm_backward(dh @ p['ff1'].T, zn, zi)
        g['o'] = weight_gradient(att, dz)
        da = (dz @ p['o'].T) @ v.swapaxes(-1, -2)
        dv = a.swapaxes(-1, -2) @ (dz @ p['o'].T)
        ds = a * (da - (da * a).sum(axis=-1, keepdims=True)) * scale
        dq = ds @ k
        dk = ds.swapaxes(-1, -2) @ q
        g['q'], g['k'], g['v'] = weight_gradient(xn, dq), weight_gradient(xn, dk), weight_gradient(xn, dv)
        dx = dz + norm_backward(dq @ p['q'].T + dk @ p['k'].T + dv @ p['v'].T, xn, xi)
        g['embed'] = np.zeros_like(p['embed'])
        np.add.at(g['embed'], ids, dx)
        g['position'] = np.zeros_like(p['position'])
        g['position'][:t] = dx.sum(axis=0)
        return loss, accuracy, g

    def update(self, gradients, lr=.003):
        if not math.isfinite(lr) or not 0 < lr <= .1 or set(gradients) != set(self.weights):
            raise ValueError('invalid update')
        grad_norm = math.sqrt(sum(float(np.sum(np.square(g, dtype=np.float64))) for g in gradients.values()))
        if not math.isfinite(grad_norm):
            raise ValueError('nonfinite gradient')
        scale = min(1, 1 / max(grad_norm, 1e-12))
        self.step += 1
        for name, parameter in self.weights.items():
            g = gradients[name] * scale
            self.m[name] = .9 * self.m[name] + .1 * g
            self.s[name] = .999 * self.s[name] + .001 * g * g
            parameter -= lr * (self.m[name] / (1 - .9 ** self.step)) / (np.sqrt(self.s[name] / (1 - .999 ** self.step)) + 1e-8)
        if any(not np.isfinite(w).all() for w in self.weights.values()):
            raise ValueError('nonfinite weight')

    def generate(self, prefix, *, max_tokens=32, eos=257, bos=256, seed=1340, temperature=.7):
        if not prefix or not 1 <= max_tokens <= 256 or not 0 <= temperature <= 2:
            raise ValueError('invalid generation settings')
        rng = np.random.default_rng(seed)
        ids = list(prefix)
        out = []
        for _ in range(max_tokens):
            logits = self.forward(np.asarray(ids[-self.config['context']:], dtype=np.int64)[None, :])[0, -1].copy()
            logits[bos] = -np.inf
            choice = int(logits.argmax()) if temperature == 0 else int(rng.choice(len(logits), p=softmax(logits.astype(np.float64) / temperature)))
            if choice == eos:
                return out, 'stop'
            out.append(choice)
            ids.append(choice)
        return out, 'length'
