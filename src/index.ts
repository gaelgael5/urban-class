import './style.css';

export * from './contract/types.ts';
export * from './contract/exportTypes.ts';
export * from './errors.ts';
export {
  fromPlantUml, type FromPlantUmlResult, type PlantUmlWarning
} from './convert/fromPlantUml.ts';
export { toPlantUml } from './convert/toPlantUml.ts';
export { toSvg } from './convert/toSvg.ts';
export {
  exportDocument, type ExportDocumentOptions
} from './export/exportDiagram.ts';
export { exportCapabilities } from './export/capabilities.ts';
export { UrbanClassElement } from './web-component/UrbanClassElement.tsx';

import { UrbanClassElement } from './web-component/UrbanClassElement.tsx';

if (!customElements.get('urban-class')) {
  customElements.define('urban-class', UrbanClassElement);
}
