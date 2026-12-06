/* Aile içinde "kim çalışıyor" adı: bu cihazda saklanır, kayıtlarla gönderilir. */
export function getWho(): string {
  try {
    return localStorage.getItem("kte_who") ?? "";
  } catch {
    return "";
  }
}
export function setWho(v: string) {
  try {
    localStorage.setItem("kte_who", v.trim().slice(0, 30));
    window.dispatchEvent(new Event("kte-who"));
  } catch {
    /* yok say */
  }
}
