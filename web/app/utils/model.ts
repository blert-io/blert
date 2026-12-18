import modelNames from '../../resources/model_names.json';

const MODEL_BASE_URL = 'https://sprites.blert.io/models';

export type ModelFileName = keyof typeof modelNames;

/**
 * Returns the URL of a 3D model file.
 * @param fileName The model's repo path relative to `web/public/models`.
 * @return The asset URL for the model.
 */
export function getModelUrl(fileName: ModelFileName): string {
  if (process.env.NODE_ENV === 'production') {
    return `${MODEL_BASE_URL}/${modelNames[fileName]}`;
  }
  return `/models/${fileName}`;
}
