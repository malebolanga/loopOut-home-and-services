export const MAP_PROVIDERS = {
  googleRoad: {
    id: 'googleRoad', name: 'Road Map', shortName: 'Road', description: 'Street navigation & roads',
    url: 'https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', maxZoom: 20, subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
  },
  googleSatellite: {
    id: 'googleSatellite', name: 'Satellite', shortName: 'Satellite', description: 'High-res satellite & terrain',
    url: 'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', maxZoom: 20, subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
  },
  voyager: {
    id: 'voyager', name: 'Clean View', shortName: 'Clean', description: 'Clean cartographic map',
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', maxZoom: 19, subdomains: ['a', 'b', 'c', 'd'],
  },
};
