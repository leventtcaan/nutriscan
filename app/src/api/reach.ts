let last = true;

/** Set by the HTTP client: whether the last question got any answer, a refusal too. */
export const noteReach = (ok: boolean) => { last = ok; };

/** False after a broken connection or a timeout. "Nobody knows it" and "nobody could be asked" are not the same. */
export const reached = () => last;
