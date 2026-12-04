/** ช่องที่โฟกัสต้องห่างขอบบนของแถบล่างอย่างน้อยเท่านี้ (px) */
const STICKY_BOTTOM_GAP = 12;

/**
 * แถบที่ติดขอบล่างจอ (`data-sticky-bottom` — เช่นแถบปุ่มของหน้าซื้อสินค้า / หน้าสร้างสัญญา) บังช่องที่เพิ่งย้ายโฟกัสมาได้
 * โดยที่ `scrollIntoView` ไม่เลื่อนให้ เพราะช่องยังอยู่ในจอ (scroll-margin ไม่ช่วย — Chrome ตรวจ 3/12)
 * ⇒ เลื่อนกล่องเลื่อนที่ใกล้ที่สุดขึ้นเท่าส่วนที่บัง · ไม่มีแถบ/ไม่บัง = ไม่ทำอะไร
 */
export function clearStickyBottom(el: HTMLElement) {
  let barTop = Infinity;
  document.querySelectorAll<HTMLElement>('[data-sticky-bottom]').forEach((bar) => {
    const r = bar.getBoundingClientRect();
    if (r.height > 0 && r.top < window.innerHeight) barTop = Math.min(barTop, r.top);
  });
  if (barTop === Infinity) return;
  const overlap = el.getBoundingClientRect().bottom + STICKY_BOTTOM_GAP - barTop;
  if (overlap <= 0) return;
  let scroller: HTMLElement | null = el.parentElement;
  while (scroller) {
    const { overflowY } = getComputedStyle(scroller);
    if (/(auto|scroll)/.test(overflowY) && scroller.scrollHeight > scroller.clientHeight) break;
    scroller = scroller.parentElement;
  }
  (scroller ?? document.scrollingElement ?? document.documentElement).scrollBy({ top: overlap });
}
