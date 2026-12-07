/**
 * Commande de test « realMouse » : pilote la vraie souris de
 * Playwright (événements de pointeur natifs, capture de pointeur
 * réelle), là où les événements synthétiques dispatchEvent ne
 * reproduisent pas setPointerCapture.
 *
 * Les coordonnées sont celles du test (clientX/clientY dans l'iframe
 * du test) ; la commande les convertit en coordonnées de la page en
 * tenant compte de la position et de l'échelle de l'iframe.
 *
 * actions : [{ type: 'move' | 'down' | 'up' | 'dblclick', x, y, steps? }
 *            | { type: 'key-down' | 'key-up' | 'press', key }
 *            | { type: 'type', text }]
 */
export async function realMouse(context, actions, viewportWidth) {
  if (context.provider.name !== 'playwright') {
    throw new Error('realMouse : fournisseur playwright requis');
  }
  const box = await context.iframe.owner().boundingBox();
  const scale = box.width / viewportWidth;
  const { mouse, keyboard } = context.page;
  const at = (action) => [
    box.x + action.x * scale, box.y + action.y * scale
  ];
  for (const action of actions) {
    if (action.type === 'key-down') {
      await keyboard.down(action.key);
    } else if (action.type === 'key-up') {
      await keyboard.up(action.key);
    } else if (action.type === 'press') {
      await keyboard.press(action.key);
    } else if (action.type === 'type') {
      await keyboard.type(action.text);
    } else {
      const [ x, y ] = at(action);
      await mouse.move(x, y, { steps: action.steps ?? 1 });
      if (action.type === 'down') {
        await mouse.down();
      } else if (action.type === 'up') {
        await mouse.up();
      } else if (action.type === 'dblclick') {
        await mouse.dblclick(x, y);
      }
    }
  }
}
