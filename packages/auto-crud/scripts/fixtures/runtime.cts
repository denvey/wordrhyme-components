import runtime = require('@wordrhyme/auto-crud/runtime');

const loadOptions: runtime.AutoCrudDataSourceLoader = ({ field }) => [
  { value: field, label: field },
];
runtime.dataSources.register('runtime-consumer', loadOptions);
