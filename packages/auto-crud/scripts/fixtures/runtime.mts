import {
  dataSources,
  tablePagination,
  type AutoCrudDataSourceLoader,
} from '@wordrhyme/auto-crud/runtime';

const loadOptions: AutoCrudDataSourceLoader = ({ field }) => [
  { value: field, label: field },
];
dataSources.register('runtime-consumer', loadOptions);
tablePagination.register('runtime-consumer', {
  locale: { page: (page, total) => `${page} / ${total}` },
});
