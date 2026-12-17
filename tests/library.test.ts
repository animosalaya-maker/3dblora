import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesLibraryFilters, type LibraryItem } from "../lib/library";
import { libraryItemToStudioPart } from "../lib/library-to-part";
import { canManageLibrary, canReadLibrary } from "../lib/library-permissions";

const washer: LibraryItem = {
 id:"1",code:"ISO7089-M6",name:"وردة مسطحة M6",description:"مرجع ISO 7089",
 studioShape:"ring",specialty:{code:"mechanical",name:"ميكانيكا"},type:{code:"washer",name:"وردة"},
 material:{code:"steel",name:"فولاذ"},standard:{code:"ISO 7089",title:"Plain washers"},
 source:{code:"ISO",name:"ISO",url:"https://www.iso.org"},license:{code:"ref",name:"مرجعي"},
 accuracy:{code:"std",label:"اسمي",note:"تحقق من المصدر"},unit:{code:"mm",symbol:"mm",label:"مليمتر"},
 measurements:[
  {name:"القطر الداخلي الاسمي",value:6.4,unit:{symbol:"mm"}},
  {name:"القطر الخارجي الاسمي",value:12,unit:{symbol:"mm"}},
  {name:"السماكة الاسمية",value:1.6,unit:{symbol:"mm"}}
 ]
};

test("library search matches code, name and description without case sensitivity",()=>{
 assert.equal(matchesLibraryFilters(washer,{q:"iso7089"}),true);
 assert.equal(matchesLibraryFilters(washer,{q:"وردة"}),true);
 assert.equal(matchesLibraryFilters(washer,{q:"not-found"}),false);
});
test("library filters compose across specialty, type, material, standard, source and exact size",()=>{
 assert.equal(matchesLibraryFilters(washer,{specialty:"mechanical",type:"washer",material:"steel",standard:"ISO 7089",source:"ISO",size:12}),true);
 assert.equal(matchesLibraryFilters(washer,{specialty:"electronics"}),false);
 assert.equal(matchesLibraryFilters(washer,{type:"bolt"}),false);
 assert.equal(matchesLibraryFilters(washer,{material:"aluminium"}),false);
 assert.equal(matchesLibraryFilters(washer,{standard:"DIN 125"}),false);
 assert.equal(matchesLibraryFilters(washer,{source:"OTHER"}),false);
 assert.equal(matchesLibraryFilters(washer,{size:11}),false);
});
test("only authenticated users can read and only admins can manage library records",()=>{
 assert.equal(canReadLibrary(null),false);
 assert.equal(canReadLibrary({id:"u1",role:"USER"}),true);
 assert.equal(canManageLibrary({id:"u1",role:"USER"}),false);
 assert.equal(canManageLibrary({id:"a1",role:"ADMIN"}),true);
});
test("known ring dimensions map to custom Studio part in millimetres",()=>{
 assert.deepEqual(libraryItemToStudioPart(washer),{
  code:"ISO7089-M6",name:"وردة مسطحة M6",quantity:1,shape:"ring",
  dimensions:{width:12,height:1.6,depth:6.4}, material:"فولاذ",
  specification:"مرجع المقاس: ISO 7089 · المادة المرجعية: فولاذ · المصدر: ISO · تحقق من المصدر"
 });
});
test("unknown shapes and incomplete geometry return null instead of guessed dimensions",()=>{
 assert.equal(libraryItemToStudioPart({...washer,studioShape:null}),null);
 assert.equal(libraryItemToStudioPart({...washer,studioShape:"box"}),null);
 assert.equal(libraryItemToStudioPart({...washer,measurements:washer.measurements.slice(0,2)}),null);
 assert.equal(libraryItemToStudioPart({...washer,measurements:washer.measurements.map(m=>m.name==="القطر الداخلي الاسمي"?{...m,value:13}:m)}),null);
});
