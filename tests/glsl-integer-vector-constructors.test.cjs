const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');

const vector = /^[iu]vec[234]$/;
const floatCalls = /^(?:(?:vec[234])|float|sign|floor|ceil|round(?:Even)?|fract|trunc|sqrt|exp2?|log2?|sin|cos|tan)$/;
const scalarCast = /^(int|uint)$/;
const floatLiteral = /^(?:\d+\.\d*|\.\d+|\d+[eE][+-]?\d)/;

function violations(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, value => value.replace(/[^\r\n]/g, ' '));
  const tokens = [...code.matchAll(/[A-Za-z_]\w*|(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?[uUfF]?|[^\s]/g)];
  const stack = [], errors = [];
  for (const [i, token] of tokens.entries()) {
    const value = token[0], outer = stack.at(-1);
    if (value === '(' || value === '[') {
      const name = value === '(' ? tokens[i-1]?.[0]??'' : '';
      stack.push({ name, count: 1, uncast: false, index: token.index });
    } else if (value === ',' && outer) {
      outer.count++;
    } else if ((value === ')' || value === ']') && outer) {
      stack.pop();
      // ivec2(floor(vec2Value)) is a whole-vector conversion, not mixed scalar arguments.
      if (vector.test(outer.name) && outer.count > 1 && outer.uncast)
        errors.push(code.slice(0,outer.index).split('\n').length);
      const parent = stack.at(-1);
      if (parent && !scalarCast.test(outer.name) && !vector.test(outer.name))
        parent.uncast ||= outer.uncast || floatCalls.test(outer.name);
    } else if (outer && floatLiteral.test(value)) {
      outer.uncast = true;
    }
  }
  return errors;
}

test('production GLSL never passes implicit float expressions to mixed-argument integer vector constructors', () => {
  assert.deepEqual(violations('ivec2(sign(d.x),0);\nuvec3(0u, max(ceil(x), 2.0), 1u);'), [1,2]);
  assert.deepEqual(violations('ivec2(int(sign(d.x)),0);\nuvec2(0u,uint(round(y)));\nivec2(floor(v));'), []);
  assert.deepEqual(violations('// ivec2(sign(d.x),0);\nivec2(1, 0);'), []);
  const dir = join(__dirname,'..','src','render','shaders');
  for (const file of readdirSync(dir,{recursive:true}).filter(f=>/\.(vert|frag)$/.test(f))) {
    const found = violations(readFileSync(join(dir,file),'utf8'));
    assert.deepEqual(found,[],`${file}:${found.join(', ')}: cast float components to int or uint explicitly`);
  }
});
