// Returns true only when a proposed passage connects two different components.
export function disjointSets(size) {
  const parent = Array.from({ length: size }, (_, i) => i);
  function root(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  return (a, b) => {
    const x = root(a);
    const y = root(b);
    if (x === y) return false;
    parent[x] = y;
    return true;
  };
}
