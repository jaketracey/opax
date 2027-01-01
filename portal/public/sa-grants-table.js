/** Source-record text only: no recipient facets, person links or identity keys. */
import {dataTableHTML} from './datatable.js?v=a72805bf43';
// Keep the shared numeric/CSV contract; only SA's visible zero cents are removed.
const withoutZeroCents=value=>value.replace(/(\$[\d,]+)\.00(?=["<]|$)/g,'$1');
export const saGrantsPhoneColumns=['recipient','year','amount','project_title','project_description','region','locator'];
export const saGrantsConfig=(rows,id)=>({
  id:'sa-grants-'+id,caption:'Published awards'+(rows[0]?.year?' · '+rows[0].year.replace('-','–'):''),pageType:'grants',urlKey:'sa'+id.slice(0,8),pageSize:10,rows,
  // Use the shared narrow sort control. The SA layout stacks the original cells
  // so long descriptions and the linked row number each have their own line.
  phone:{meta:[],figure:[]},columnsVisible:saGrantsPhoneColumns,
  searchGuide:{
    hint:'Project, recipient or CSV row',
    empty:{
      message:'No matching awards in this year. Check the CSV row number or try the other year.',
      links:rows.length?[{label:'View source listing',href:rows[0].source_url}]:[],
    },
  },
  // Keep CSV row 2 distinct from rows 20 and 200 within this source file.
  searchPredicate:search=>/^csv row [1-9]\d*$/.test(search)?row=>row.locator.toLowerCase()===search:null,
  columns:[
    {key:'recipient',label:'Recipient',type:'text',primary:true},
    {key:'year',label:'Year',type:'category',facet:'multi',hideWhenConstant:false},
    {key:'amount',label:'Amount',type:'money',format:'exact',align:'end'},
    {key:'project_title',label:'Project',type:'text'},
    {key:'project_description',label:'Project description',type:'text'},
    {key:'region',label:'Region as published',type:'text'},
    {key:'locator',label:'Source row',type:'text',href:row=>row.source_url},
    ...['programme','amount_as_published','resource_id','sheet','source_row','dataset_url','source_url','snapshot','sha256','licence','licence_url'].map(key=>({key,label:({sha256:'SHA-256',resource_id:'Resource UUID'})[key]||key.replaceAll('_',' '),type:'text'})),
  ],export:{filename:'sa-grants-'+id+'.csv'},
});
export function saGrantsTableHTML(config,page,url){
  return dataTableHTML(config,page,url)
    .replace(/<td\b[^>]*data-label="Amount"[^>]*>[\s\S]*?<\/td>/g,withoutZeroCents);
}
export function decorateSAGrants(root){
  for(const cell of root.querySelectorAll('td[data-label="Amount"]')){
    const value=cell.querySelector('.dt-value');
    if(value)value.textContent=withoutZeroCents(value.textContent);
    cell.title=withoutZeroCents(cell.title);
  }
}
