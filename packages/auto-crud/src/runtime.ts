/** Shared configuration and registries without table or form rendering dependencies. */
export {
  components,
  dataSources,
  formComponents,
  tablePagination,
  normalizeDataSourceConfig,
  normalizeOptions,
} from './lib/registries';
export type {
  AutoCrudDataSourceConfig,
  AutoCrudDataSourceContext,
  AutoCrudDataSourceEntry,
  AutoCrudDataSourceLoader,
  AutoCrudDataSourceRegistration,
  AutoCrudFormComponentConfig,
  AutoCrudOption,
} from './lib/registries';
export { crudActions } from './lib/crud-actions';
export type {
  CrudActionBase,
  CrudActionEntry,
  CrudActionRegistration,
  CrudActionZone,
} from './lib/crud-actions';
export { formatDate, setDateFormatter } from './lib/format';
export type { DateLocaleOptions, DateFormatter, DateFormatPreset } from './lib/format';
