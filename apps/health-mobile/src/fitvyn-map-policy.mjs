// Only explicit geographic map surfaces may request the map provider.
export const mapProvider='https://tiles.openfreemap.org';
export const mapScreens=Object.freeze([26,30,31,34,35,37,40,41,43,48,54,57,58]);
export const geographicScreen=id=>mapScreens.includes(Number(id));
