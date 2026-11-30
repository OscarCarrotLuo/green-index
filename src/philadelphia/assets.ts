/** Resolve public research assets for Vite development and /green-index/ deployment. */
export const researchAsset = (path:string) => `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`;
export const vegetationBase = researchAsset('data/philadelphia/vegetation-2d');
export const solarBase = researchAsset('data/philadelphia/solar');
export const solarCityBase = researchAsset('data/philadelphia/solar-citywide');
export const solarCityV2Base = researchAsset('data/philadelphia/solar-citywide-v2');
/** Current citywide solar map: the v2 model output with accepted reviewed non-PV corrections (model not retrained). v1/v2 folders stay as published. */
export const solarCityCurrentBase = researchAsset('data/philadelphia/solar-reviewed-corrections-v3');
export const solarRetrainBase = researchAsset('data/philadelphia/solar-retraining');
