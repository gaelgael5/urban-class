import './style.css';

export * from './contract/types.ts';
export * from './errors.ts';
export { UrbanClassElement } from './web-component/UrbanClassElement.tsx';

import { UrbanClassElement } from './web-component/UrbanClassElement.tsx';

if (!customElements.get('urban-class')) {
  customElements.define('urban-class', UrbanClassElement);
}
