// 이 브라우저에 남기는 것. 설정과 마을의 기억을 이름마다 하나씩 적어 둔다. 저장이 막힌 창에서도 게임은 켜져야 하므로 던지지 않는다.
const at = (k) => `living-realm.${k}`;

export const store = {
  /** 적힌 글을 그대로 돌려준다. 없거나 읽을 수 없으면 null이다. */
  text(k) { try { return localStorage.getItem(at(k)); } catch { return null; } },
  get(k, fallback) { const v = store.text(k); if (v === null) return fallback; try { return JSON.parse(v); } catch { return fallback; } },
  /** 적었으면 참. 저장이 막혔거나 자리가 없으면 거짓이다. */
  put(k, text) { try { localStorage.setItem(at(k), text); return true; } catch { return false; } },
  set(k, v) { return store.put(k, JSON.stringify(v)); },
  /** 지웠으면 참 */
  drop(k) { try { localStorage.removeItem(at(k)); return true; } catch { return false; } },
};
