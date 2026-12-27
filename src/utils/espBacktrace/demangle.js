/**
 * Names-only C++ (Itanium ABI) demangler for the call stack: `_ZN6sensor5Store4pushEi`
 * becomes `sensor::Store::push`. Parameter types are not printed and template arguments
 * are shown as `<>`. Anything this does not understand is returned unchanged.
 */

const OPERATORS = {
  nw: ' new', na: ' new[]', dl: ' delete', da: ' delete[]', aS: '=', pl: '+', mi: '-',
  ml: '*', dv: '/', eq: '==', ne: '!=', lt: '<', gt: '>', le: '<=', ge: '>=', cl: '()',
  ix: '[]', ls: '<<', rs: '>>', pL: '+=', mI: '-=', pp: '++', mm: '--', nt: '!', pt: '->',
  de: '*', ad: '&', an: '&', or: '|', aa: '&&', oo: '||',
};

const BUILTIN = 'vwbcahstijlmxynofdegz';

export function demangle(symbol) {
  const s = String(symbol || '');
  if (!s.startsWith('_Z')) return s;
  let i = 2;
  const fail = () => { throw new Error('unsupported'); };

  const sourceName = () => {
    const m = /^\d+/.exec(s.slice(i));
    if (!m) fail();
    i += m[0].length;
    const name = s.substr(i, Number(m[0]));
    if (name.length !== Number(m[0])) fail();
    i += name.length;
    return name.startsWith('_GLOBAL__N') ? '(anonymous namespace)' : name;
  };

  /** Skip one type inside template arguments. */
  const skipType = () => {
    const c = s[i];
    if (c === undefined) fail();
    if ('PROKVCG'.includes(c)) { i++; skipType(); } else if (BUILTIN.includes(c)) i++;
    else if (/\d/.test(c)) { sourceName(); if (s[i] === 'I') skipArgs(); } else if (c === 'N') { i++; while (s[i] !== 'E') skipType(); i++; } else if (c === 'I') skipArgs();
    else if (c === 'S' || c === 'T') {
      const m = /^(S[tabsiod]|[ST][0-9A-Z]*_)/.exec(s.slice(i));
      if (!m) fail();
      i += m[0].length;
    } else if (c === 'L') {
      const end = s.indexOf('E', i);
      if (end < 0 || s[i + 1] === '_') fail();
      i = end + 1;
    } else fail();
  };
  const skipArgs = () => {
    i++; // I
    while (s[i] !== 'E') skipType();
    i++;
  };

  const unqualified = (parts) => {
    if (/\d/.test(s[i])) return sourceName();
    const two = s.slice(i, i + 2);
    const last = () => (parts[parts.length - 1] || fail()).replace(/<>$/, '');
    if (/^C[123]$/.test(two)) { i += 2; return last(); }
    if (/^D[012]$/.test(two)) { i += 2; return `~${last()}`; }
    if (OPERATORS[two]) { i += 2; return `operator${OPERATORS[two]}`; }
    return fail();
  };

  try {
    let name;
    if (s[i] === 'L') i++;
    if (s[i] === 'N') {
      i++;
      while ('rVKRO'.includes(s[i])) i++;
      const parts = [];
      while (s[i] !== 'E') {
        if (s.startsWith('St', i)) { i += 2; parts.push('std'); } else if (s[i] === 'I') { skipArgs(); parts[parts.length - 1] += '<>'; } else if (s[i] === 'L') i++;
        else parts.push(unqualified(parts));
      }
      name = parts.join('::');
    } else {
      const std = s.startsWith('St', i);
      if (std) i += 2;
      name = `${std ? 'std::' : ''}${unqualified([])}${s[i] === 'I' ? '<>' : ''}`;
    }
    // GCC/Clang clone suffixes (.isra.0, .constprop.1, .specialized.1) are kept.
    const clone = /\.[A-Za-z_][\w.]*$/.exec(s);
    return name ? `${name}${clone ? ` [${clone[0].slice(1)}]` : ''}` : s;
  } catch {
    return s;
  }
}
