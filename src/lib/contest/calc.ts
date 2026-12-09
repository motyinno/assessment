/**
 * Arithmetic for the estimate calculator: + − × ÷, parentheses, decimals and
 * scientific shorthand like 1e12. A tiny recursive-descent parser, so no eval.
 * Returns null for anything it can't read.
 */
export function evaluate(expr: string): number | null {
  const src = expr.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/,/g, "").replace(/\s+/g, "");
  if (!src) return null;
  let i = 0;

  const peek = () => src[i];
  function number(): number | null {
    const m = /^(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i));
    if (!m) return null;
    i += m[0].length;
    return Number(m[0]);
  }
  function factor(): number | null {
    if (peek() === "-") {
      i++;
      const v = factor();
      return v === null ? null : -v;
    }
    if (peek() === "(") {
      i++;
      const v = expression();
      if (v === null || peek() !== ")") return null;
      i++;
      return v;
    }
    return number();
  }
  function term(): number | null {
    let v = factor();
    while (v !== null && (peek() === "*" || peek() === "/")) {
      const op = src[i++];
      const r = factor();
      if (r === null) return null;
      v = op === "*" ? v * r : v / r;
    }
    return v;
  }
  function expression(): number | null {
    let v = term();
    while (v !== null && (peek() === "+" || peek() === "-")) {
      const op = src[i++];
      const r = term();
      if (r === null) return null;
      v = op === "+" ? v + r : v - r;
    }
    return v;
  }

  const v = expression();
  if (v === null || i !== src.length || !Number.isFinite(v)) return null;
  return v;
}

/** Compact display of a calculator result: up to 6 significant digits. */
export function formatNumber(n: number): string {
  if (n === 0) return "0";
  const abs = Math.abs(n);
  if (abs >= 1e15 || abs < 1e-6) return n.toExponential(3);
  return Number(n.toPrecision(6)).toLocaleString("en-US", { maximumFractionDigits: 6 });
}
