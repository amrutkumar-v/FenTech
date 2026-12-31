import type { Translate } from './translate'

/**
 * Translates the whole page in place: texts, field names, hints, menus, messages and the window title.
 * It watches the page, so new content is translated before it is painted. The English original of every
 * text is kept, so switching back is exact and half-filled forms are not lost.
 * What the user typed into a field is never touched, nor anything marked translate="no".
 */
const ATTRIBUTES = ['placeholder', 'aria-label', 'title', 'alt', 'data-label']
const SKIP = '[translate="no"],script,style,textarea,code'

export function translatePage(root: HTMLElement) {
  const texts = new WeakMap<Text, { from: string; shown: string }>()
  const attributes = new WeakMap<Element, Map<string, { from: string; shown: string }>>()
  let translate: Translate | null = null

  const source = (node: Text) => {
    const kept = texts.get(node)
    return kept && kept.shown === node.data ? kept.from : node.data
  }

  /** React writes "Owed: ₹500" as two neighbouring texts. They are read as one sentence, because Kannada orders words differently. */
  function run(first: Text) {
    const nodes: Text[] = []
    for (let n: Node | null = first; n && n.nodeType === Node.TEXT_NODE; n = n.nextSibling) nodes.push(n as Text)
    const from = nodes.map(source)
    const whole = from.join('')
    const to = translate ? translate(whole) : whole
    nodes.forEach((node, i) => {
      const shown = to === whole ? from[i]! : i === 0 ? to : ''
      if (to === whole) texts.delete(node)
      else texts.set(node, { from: from[i]!, shown })
      if (node.data !== shown) node.data = shown
    })
  }

  const runsIn = (parent: Node) => {
    for (let n = parent.firstChild; n; n = n.nextSibling) if (n.nodeType === Node.TEXT_NODE && n.previousSibling?.nodeType !== Node.TEXT_NODE) run(n as Text)
  }

  function attribute(el: Element, name: string) {
    const now = el.getAttribute(name)
    if (now === null) return
    const kept = attributes.get(el)?.get(name)
    const from = kept && kept.shown === now ? kept.from : now
    const shown = translate ? translate(from) : from
    if (!attributes.has(el)) attributes.set(el, new Map())
    attributes.get(el)!.set(name, { from, shown })
    if (shown !== now) el.setAttribute(name, shown)
  }

  function element(el: Element) {
    for (const name of ATTRIBUTES) attribute(el, name)
    runsIn(el)
  }

  function tree(top: Element) {
    if (top.closest(SKIP)) {
      if (top.tagName === 'TEXTAREA') for (const name of ATTRIBUTES) attribute(top, name)
      return
    }
    element(top)
    for (const child of top.children) tree(child)
  }

  const observer = new MutationObserver((changes) => {
    for (const c of changes) {
      const el = c.type === 'characterData' ? c.target.parentElement : (c.target as Element)
      if (!el || !el.isConnected) continue
      if (c.type === 'attributes') {
        if (!el.closest(SKIP) || el.tagName === 'TEXTAREA') attribute(el, c.attributeName!)
      } else if (!el.closest(SKIP)) {
        runsIn(el)
        for (const node of c.addedNodes) if (node instanceof Element) tree(node)
      }
    }
    observer.takeRecords() // our own changes
  })

  return (next: Translate | null) => {
    observer.disconnect()
    translate = next
    tree(root)
    if (next) observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES })
  }
}
