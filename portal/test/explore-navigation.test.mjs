import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { mountMatrix } from '../public/matrix.js'
import { mountWordsDollars } from '../public/wordsdollars.js'
import { mountThenVsNow } from '../public/thenvsnow.js'

for (const mount of [mountMatrix, mountWordsDollars, mountThenVsNow]) {
  test(mount.name + ' keeps the tool open for modified clicks and closes for same-tab navigation', async t => {
    const dom = new JSDOM('<dialog open><div></div></dialog>', { url: 'https://opax.test/explore' })
    const { document, MouseEvent } = dom.window
    const previous = globalThis.document
    globalThis.document = document
    t.after(() => { globalThis.document = previous; dom.window.close() })
    t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }))
    const dialog = document.querySelector('dialog')
    dialog.close = () => { dialog.open = false } // jsdom exposes open but not close().
    const host = dialog.firstElementChild
    const tool = mount(host)
    t.after(() => tool.destroy())
    await new Promise(resolve => setImmediate(resolve))

    // Exercise the delegated handlers without loading a live result or following a link.
    const link = document.createElement('a')
    link.href = '/doc/example'
    link.innerHTML = '<span>Open a source</span>'
    host.firstElementChild.append(link)
    document.addEventListener('click', event => event.preventDefault())
    const click = options => link.firstElementChild.dispatchEvent(new MouseEvent('click', {
      bubbles: true, cancelable: true, ...options,
    }))
    for (const options of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }, { button: 2 }]) {
      click(options)
      assert.ok(dialog.open, JSON.stringify(options))
    }
    link.addEventListener('click', event => event.preventDefault(), { once: true })
    click({})
    assert.ok(dialog.open)
    click({ button: 0, detail: 0 })
    assert.equal(dialog.open, false, 'keyboard activation closes the dialog')
    dialog.open = true
    click({ button: 0, detail: 1 })
    assert.equal(dialog.open, false, 'ordinary click closes the dialog')
  })
}
