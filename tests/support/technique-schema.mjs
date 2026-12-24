import { TECHNIQUE_ITEM_TYPE } from "../../scripts/core/constants.mjs";
import { createTechniqueDataModel } from "../../scripts/features/techniques/model.mjs";
import { fields, installFakePf1 } from "./fake-pf1-model.mjs";

/** Leave the data fields on `globalThis.foundry`, register the model as init does, return its schema. */
export function installTechniqueSchema() {
  const fake = installFakePf1();
  const { schema } = createTechniqueDataModel();
  fake.restore();

  globalThis.foundry = { ...globalThis.foundry, data: { fields } };
  globalThis.CONFIG = {
    ...globalThis.CONFIG,
    Item: { dataModels: { [TECHNIQUE_ITEM_TYPE]: { schema } } },
  };
  return schema;
}
