import {mountDataTable} from './datatable.js?v=a72805bf43';
import {aggregateConfig} from './budget-table.js?v=72f6de847d';
const root=document.querySelector('[data-datatable="budget-aggregates"]');
if(root) {
  const data=root.parentElement.querySelector('[data-budget-rows]');
  if(data) mountDataTable(root.parentElement,{...aggregateConfig,rows:JSON.parse(data.textContent)});
}
