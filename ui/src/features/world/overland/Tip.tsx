/** What there is to say about whatever is pointed at on a map. */
export interface Pointed { text: string; x: number; y: number }

/** It opens towards the middle of the window, so that it fits however long it is. */
export function Tip({ text, x, y }: Pointed) {
  return <div className="overland-tip" role="tooltip" style={{
    ...(x > window.innerWidth / 2 ? { right: window.innerWidth - x + 8 } : { left: x + 14 }),
    ...(y > window.innerHeight * 0.8 ? { bottom: window.innerHeight - y + 8 } : { top: y + 18 }),
  }}>{text}</div>
}
