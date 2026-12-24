/**
 * The technique schema, built on the parts of Foundry's data fields our code
 * relies on. The real classes are exercised in Foundry.
 */

import { TECHNIQUE_ITEM_TYPE } from "../../scripts/core/constants.mjs";
import { createTechniqueDataModel } from "../../scripts/features/techniques/model.mjs";

class DataField {
  constructor(options = {}) {
    this.initial = options.initial;
    this.required = options.required;
  }
  /** Like Foundry: an optional field without `initial` starts undefined. */
  getInitialValue(data) {
    return this.initial instanceof Function ? this.initial(data) : this.initial;
  }
}

class SchemaField extends DataField {
  constructor(fields, options) {
    super(options);
    this.fields = fields;
  }
}

class ArrayField extends DataField {
  constructor(element, options) {
    super(options);
    this.element = element;
  }
}

const fields = {
  SchemaField,
  ArrayField,
  SetField: class extends ArrayField {},
  ObjectField: class extends DataField {},
  StringField: class extends DataField {},
  HTMLField: class extends DataField {},
  NumberField: class extends DataField {},
  BooleanField: class extends DataField {},
};

/** Add the fields to `globalThis.foundry`, register the model as init does, return its schema. */
export function installTechniqueSchema() {
  globalThis.foundry = {
    ...globalThis.foundry,
    abstract: {
      TypeDataModel: class {
        static get schema() {
          return new SchemaField(this.defineSchema());
        }
      },
    },
    data: { fields },
  };
  const model = createTechniqueDataModel();
  globalThis.CONFIG = {
    ...globalThis.CONFIG,
    Item: { dataModels: { [TECHNIQUE_ITEM_TYPE]: model } },
  };
  return model.schema;
}
