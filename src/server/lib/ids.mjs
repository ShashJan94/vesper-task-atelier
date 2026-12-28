let counter = 0;
export function newId() { counter = (counter + 1) % 100000; return `${Date.now().toString(36)}${counter.toString(36)}`; }
