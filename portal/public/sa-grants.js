import {mountDataTable} from './datatable.js?v=20eef38b2e';
import {saGrantsConfig,decorateSAGrants} from './sa-grants-table.js?v=b1b98d4db6';
for(const root of document.querySelectorAll('[data-sa-grants-table]')){
  const rows=JSON.parse(root.querySelector('[data-sa-grants-rows]').textContent);
  new MutationObserver(()=>decorateSAGrants(root)).observe(root,{childList:true});
  mountDataTable(root,saGrantsConfig(rows,root.dataset.saGrantsTable));
  decorateSAGrants(root);
}
