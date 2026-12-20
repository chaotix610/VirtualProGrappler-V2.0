import{r as e}from"./rolldown-runtime-C0FnF6B9.js";import{r as t}from"./assets-Nr_rFwoD.js";import{L as n,St as r,_ as i,_t as a,ft as o,vt as s,wt as c,xt as l}from"./index-Blh4cSTB.js";import{d as u,l as d,n as f,p as ee}from"./CharacterComposer-ByQ-D7Bq.js";import{d as te,f as ne,n as re,p as ie,t as ae,u as oe}from"./wrestlers-jfI4FCKX.js";var se=e({cawModelPath:()=>g,compileCawModelBytes:()=>y,isCawModelPath:()=>_,parseCawModelPath:()=>v,withCawModelBytes:()=>ue}),p=`caw-model:`,ce=8,m=new Map,h;function g(e){return`${p}${e.id}@${e.revision}:c${e.look.activeCostume}`}function _(e){return e.startsWith(p)}function v(e){if(!_(e))return null;let t=/^caw-model:(caw_[a-f0-9-]+)@(\d+):c(\d+)$/.exec(e);return t?{id:t[1],revision:Number(t[2]),costumeIndex:Number(t[3])}:null}function le(){return h||=d().then(e=>({manifest:e,lookBook:new u(e)})).catch(e=>{throw h=void 0,e}),h}async function y(e,t={}){let n=g(e),r=!t.bypassCache&&!t.fetchBytes&&!t.manifest;if(r){let e=m.get(n);if(e)return m.delete(n),m.set(n,e),e}let i=(async()=>{let n=t.manifest?{manifest:t.manifest,lookBook:new u(t.manifest)}:await le(),r=e.look.costumes[e.look.activeCostume]??e.look.costumes[0],i=ee(n.lookBook,{fields:{}},r?.fields??{}),a=n.lookBook.recipe(i,{entrance:!1});return f(n.manifest,a,{name:e.id,fetchBytes:t.fetchBytes,encodePng:t.encodePng,rootScale:t.rootScale})})();if(!r)return i;for(i.catch(()=>{m.get(n)===i&&m.delete(n)}),m.set(n,i);m.size>ce;){let e=m.keys().next().value;if(e!==void 0)m.delete(e);else break}return i}function ue(e,t,n){return async(r,i)=>{if(!_(r))return e(r,i);i?.throwIfAborted();let a=v(r);if(!a)throw Error(`Invalid custom wrestler model path: ${r}`);let s=t?.get(a.id)??o(a.id);if(!s)throw Error(`Custom wrestler ${a.id} is no longer available in this save.`);let c=await y(s,n);return i?.throwIfAborted(),c}}var b=[0,0,0,1],x=e=>[e,e,e],de=[{corner:`c0`,position:[2.895939,.472763,3.004894],scaling:x(.700389),rotationQuaternion:[.65328158,.270598,-.27059809,.65328136]},{corner:`c2`,position:[-2.895939,.472763,-3.004894],scaling:x(.700389),rotationQuaternion:[-.27059809,.65328136,-.65328158,-.270598]}],S=Object.freeze({position:[0,-.187502,0],scaling:x(.833333),rotationQuaternion:b}),C=Object.freeze({raw_is_war:Object.freeze({id:`B2`,environment:S,orbitRadius:[4,25]}),royal_rumble:Object.freeze({id:`B2-RR`,environment:Object.freeze({position:[-.061583,-.130252,.206667],scaling:x(.833333),rotationQuaternion:b}),orbitRadius:[4,24.3]}),monday_nitro:Object.freeze({id:`B2-NITRO`,environment:S,orbitRadius:[4,25]})});Object.freeze([`raw_is_war`,`royal_rumble`,`monday_nitro`]);var fe=S,pe=Object.freeze({ring_platform:{position:[-.087929,-.546499,.231599],scaling:x(.825314),rotationQuaternion:b},ring_turnbuckles:{position:[-.052373,-.552425,.150632],scaling:x(.828694),rotationQuaternion:b},ring_ropes_x:{position:[-.052373,-.552425,.138181],scaling:[.828694,.828694,.760197],rotationQuaternion:b},ring_ropes_z:{position:[-.048044,-.552425,.150632],scaling:[.760197,.828694,.828694],rotationQuaternion:b}}),me=Object.freeze({default:{alpha:-Math.PI/2,beta:1.24,radius:11,target:[0,1.8,1.5]},stageWide:{alpha:-Math.PI/2,beta:1.24,radius:15.75,target:[0,2,4]},highAngle:{alpha:-Math.PI/2,beta:1.16,radius:10.5,target:[0,1.25,.6]}}),he=Object.freeze({id:`D`,arenaFill:1,wrestlerFill:.55,wrestlerGround:[.24,.24,.26],wrestlerKey:1.6,wrestlerKeyDirection:[.35,-.8,.6],wrestlerRim:.52,wrestlerRimDirection:[-.35,-.45,-.82],wrestlerRimColor:[.88,.93,1],exposure:1,contrast:1,bloom:`lightCardBloom`}),ge=Object.freeze({arena:`environment`,ceiling:`ceiling`});function w(e){let{id:t,environment:n,orbitRadius:r}=C[e];return Object.freeze({id:t,stage:e,groups:Object.freeze({...pe,environment:n,ceiling:fe}),steps:de,detachedBillboards:ge,camera:me,fov:.8,framingAspect:960/600,minZ:.1,orbit:Object.freeze({beta:[.5,1.45],radius:r}),lighting:he})}var T=Object.freeze({raw_is_war:w(`raw_is_war`),royal_rumble:w(`royal_rumble`),monday_nitro:w(`monday_nitro`)});T.raw_is_war;function _e(e){return typeof e==`string`&&Object.hasOwn(C,e)}var E=[`floor`,`barricade`,`outer`];function ve(e){if(!e.stage)return null;let t=e.stage;return Object.fromEntries(E.map(n=>[n,e[n]||l(t,n)]))}function D(e){if(!e)return`Arena definition is missing.`;if(!e.stage)return`This arena does not use a stage, so it has no approved match alignment.`;if(!_e(e.stage)||!c(e.stage))return`Stage "${e.stage}" has no approved match alignment.`;let t=ve(e);for(let n of E){if(!t[n])return`Stage "${e.stage}" lists no ${n}.`;if(!r(e.stage,n,t[n]))return`The ${n} piece does not belong to stage "${e.stage}".`}return null}function ye(e){return D(e)===null}function be(e,t){let n;if(typeof e==`string`){if(n=a(e),!n||n.stage!==t)return null}else n=e;return ye(n)?T[n.stage]:null}function xe(e){return e===`canvas`||e.startsWith(`apron-`)?`ring_platform`:e.startsWith(`turnbuckle-`)||e.startsWith(`ring-post-`)?`ring_turnbuckles`:e.startsWith(`rope-north-`)||e.startsWith(`rope-south-`)?`ring_ropes_x`:e.startsWith(`rope-east-`)||e.startsWith(`rope-west-`)?`ring_ropes_z`:null}var Se=Object.assign({"../../../data/characters/aki_man.json":`  {
   "id": "aki-man",
   "name": "AKI man",
   "rosterIndex": 1,
   "costumes": [
        {
            "costume": 1,
            "glb": "assets/characters/models/aki_man.glb",
            "parts": 20,
            "posable": true
        }
    ],
   "profile": {
    "fullName": "AKI MAN",
    "shortName": "AKI MAN",
    "height": "6'1\\"",
    "weight": "242 lb",
    "attributes": {
      "speed": 2,
      "specificWeapon": 0,
      "attack": {
        "head": 1,
        "body": 3,
        "arms": 4,
        "legs": 1,
        "flying": 3
      },
      "defence": {
        "head": 1,
        "body": 4,
        "arms": 2,
        "legs": 3,
        "flying": 3
      }
    },
    "style": {
      "index": 0,
      "name": "Wrestling"
    },

    "allParams": [
      {
        "index": 0,
        "name": "speed",
        "label": "Speed",
        "value": 2,
        "min": 0,
        "max": 7
      },
      {
        "index": 1,
        "name": "field_1",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 15
      },
      {
        "index": 2,
        "name": "field_2",
        "label": null,
        "value": 1,
        "min": 0,
        "max": 7
      },
      {
        "index": 3,
        "name": "field_3",
        "label": null,
        "value": 4,
        "min": 0,
        "max": 15
      },
      {
        "index": 4,
        "name": "field_4",
        "label": null,
        "value": 2,
        "min": 0,
        "max": 15
      },
      {
        "index": 5,
        "name": "field_5",
        "label": null,
        "value": 1,
        "min": 0,
        "max": 7
      },
      {
        "index": 6,
        "name": "field_6",
        "label": null,
        "value": 3,
        "min": 0,
        "max": 7
      },
      {
        "index": 7,
        "name": "field_7",
        "label": null,
        "value": 3,
        "min": 0,
        "max": 7
      },
      {
        "index": 8,
        "name": "field_8",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 31
      },
      {
        "index": 9,
        "name": "specific_weapon",
        "label": "Specific weapon",
        "value": 0,
        "min": 0,
        "max": 63
      },
      {
        "index": 10,
        "name": "ability_1",
        "label": "Head attack",
        "value": 2,
        "min": 0,
        "max": 15
      },
      {
        "index": 11,
        "name": "ability_2",
        "label": "Body attack",
        "value": 3,
        "min": 0,
        "max": 15
      },
      {
        "index": 12,
        "name": "ability_3",
        "label": "Arms attack",
        "value": 4,
        "min": 0,
        "max": 15
      },
      {
        "index": 13,
        "name": "ability_4",
        "label": "Legs attack",
        "value": 2,
        "min": 0,
        "max": 15
      },
      {
        "index": 14,
        "name": "ability_5",
        "label": "Flying attack",
        "value": 4,
        "min": 0,
        "max": 15
      },
      {
        "index": 15,
        "name": "ability_6",
        "label": "Head defence",
        "value": 3,
        "min": 0,
        "max": 15
      },
      {
        "index": 16,
        "name": "ability_7",
        "label": "Body defence",
        "value": 4,
        "min": 0,
        "max": 15
      },
      {
        "index": 17,
        "name": "ability_8",
        "label": "Arms defence",
        "value": 2,
        "min": 0,
        "max": 15
      },
      {
        "index": 18,
        "name": "ability_9",
        "label": "Legs defence",
        "value": 2,
        "min": 0,
        "max": 15
      },
      {
        "index": 19,
        "name": "ability_10",
        "label": "Flying defence",
        "value": 2,
        "min": 0,
        "max": 15
      },
      {
        "index": 20,
        "name": "field_20",
        "label": null,
        "value": 2,
        "min": 0,
        "max": 7
      },
      {
        "index": 21,
        "name": "field_21",
        "label": null,
        "value": 7,
        "min": 0,
        "max": 31
      },
      {
        "index": 22,
        "name": "field_22",
        "label": null,
        "value": 1,
        "min": 0,
        "max": 7
      },
      {
        "index": 23,
        "name": "field_23",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 7
      },
      {
        "index": 24,
        "name": "field_24",
        "label": null,
        "value": 3,
        "min": 0,
        "max": 15
      },
      {
        "index": 25,
        "name": "field_25",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 7
      },
      {
        "index": 26,
        "name": "field_26",
        "label": null,
        "value": 1,
        "min": 0,
        "max": 7
      },
      {
        "index": 27,
        "name": "field_27",
        "label": null,
        "value": 70,
        "min": 0,
        "max": 511
      },
      {
        "index": 28,
        "name": "field_28",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 15
      },
      {
        "index": 29,
        "name": "field_29",
        "label": null,
        "value": 3,
        "min": 0,
        "max": 15
      },
      {
        "index": 30,
        "name": "field_30",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 511
      },
      {
        "index": 31,
        "name": "field_31",
        "label": null,
        "value": 1,
        "min": 0,
        "max": 15
      },
      {
        "index": 32,
        "name": "field_32",
        "label": null,
        "value": 1,
        "min": 0,
        "max": 7
      },
      {
        "index": 33,
        "name": "field_33",
        "label": null,
        "value": 2,
        "min": 0,
        "max": 7
      },
      {
        "index": 34,
        "name": "field_34",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 15
      },
      {
        "index": 35,
        "name": "field_35",
        "label": null,
        "value": 3,
        "min": 0,
        "max": 15
      },
      {
        "index": 36,
        "name": "field_36",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 7
      },
      {
        "index": 37,
        "name": "rival_1",
        "label": null,
        "value": 2305,
        "min": 0,
        "max": 4095
      },
      {
        "index": 38,
        "name": "rival_2",
        "label": null,
        "value": 257,
        "min": 0,
        "max": 4095
      },
      {
        "index": 39,
        "name": "rival_3",
        "label": null,
        "value": 1,
        "min": 0,
        "max": 4095
      },
      {
        "index": 40,
        "name": "partner",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 4095
      },
      {
        "index": 41,
        "name": "rival_1_kind",
        "label": null,
        "value": 1,
        "min": 0,
        "max": 7
      },
      {
        "index": 42,
        "name": "rival_2_kind",
        "label": null,
        "value": 3,
        "min": 0,
        "max": 7
      },
      {
        "index": 43,
        "name": "rival_3_kind",
        "label": null,
        "value": 3,
        "min": 0,
        "max": 7
      },
      {
        "index": 44,
        "name": "partner_kind",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 7
      },
      {
        "index": 45,
        "name": "flags",
        "label": null,
        "value": 44050441,
        "min": 0,
        "max": 4294967295
      },
      {
        "index": 46,
        "name": "field_46",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 1
      },
      {
        "index": 47,
        "name": "field_47",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 1
      },
      {
        "index": 48,
        "name": "field_48",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 15
      }
    ]
  }
  }`,"../../../data/characters/steve_austin.json":`{
  "id": "steve-austin",
  "rosterIndex": 4,
  "costumeIndices": [
    4,
    5,
    6,
    7
  ],
  "profile": {
    "fullName": "STEVE AUSTIN",
    "shortName": "AUSTIN",
    "ringName": "STONE COLD",
    "height": "6'2\\"",
    "weight": "252 lb",
    "heightRaw": 14,
    "weightRaw": 152,
    "themeSong": 36,
    "entranceVideo": 4,
    "profileIndex": 6,
    "rating": {
      "rank": 18,
      "of": 64,
      "overall": 1.051,
      "situations": {
        "ground": 0.889,
        "aerial": 0.994,
        "running": 1.1,
        "counter": 1.403,
        "strike": 1.051,
        "grapple": 1.013
      },
      "deals": 13.977,
      "takes": 13.297
    },
    "attributes": {
      "speed": 2,
      "specificWeapon": 0,
      "attack": {
        "head": 2,
        "body": 3,
        "arms": 4,
        "legs": 2,
        "flying": 4
      },
      "defence": {
        "head": 3,
        "body": 4,
        "arms": 2,
        "legs": 2,
        "flying": 2
      }
    },
    "style": {
      "index": 0,
      "name": "Wrestling"
    },
    "partner": null,
    "rivals": [
      "VINCE McMAHON",
      "TRIPLE H",
      "THE ROCK"
    ],
    "allParams": [
      {
        "index": 0,
        "name": "speed",
        "label": "Speed",
        "value": 2,
        "min": 0,
        "max": 7
      },
      {
        "index": 1,
        "name": "field_1",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 15
      },
      {
        "index": 2,
        "name": "field_2",
        "label": null,
        "value": 1,
        "min": 0,
        "max": 7
      },
      {
        "index": 3,
        "name": "field_3",
        "label": null,
        "value": 4,
        "min": 0,
        "max": 15
      },
      {
        "index": 4,
        "name": "field_4",
        "label": null,
        "value": 2,
        "min": 0,
        "max": 15
      },
      {
        "index": 5,
        "name": "field_5",
        "label": null,
        "value": 1,
        "min": 0,
        "max": 7
      },
      {
        "index": 6,
        "name": "field_6",
        "label": null,
        "value": 3,
        "min": 0,
        "max": 7
      },
      {
        "index": 7,
        "name": "field_7",
        "label": null,
        "value": 3,
        "min": 0,
        "max": 7
      },
      {
        "index": 8,
        "name": "field_8",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 31
      },
      {
        "index": 9,
        "name": "specific_weapon",
        "label": "Specific weapon",
        "value": 0,
        "min": 0,
        "max": 63
      },
      {
        "index": 10,
        "name": "ability_1",
        "label": "Head attack",
        "value": 2,
        "min": 0,
        "max": 15
      },
      {
        "index": 11,
        "name": "ability_2",
        "label": "Body attack",
        "value": 3,
        "min": 0,
        "max": 15
      },
      {
        "index": 12,
        "name": "ability_3",
        "label": "Arms attack",
        "value": 4,
        "min": 0,
        "max": 15
      },
      {
        "index": 13,
        "name": "ability_4",
        "label": "Legs attack",
        "value": 2,
        "min": 0,
        "max": 15
      },
      {
        "index": 14,
        "name": "ability_5",
        "label": "Flying attack",
        "value": 4,
        "min": 0,
        "max": 15
      },
      {
        "index": 15,
        "name": "ability_6",
        "label": "Head defence",
        "value": 3,
        "min": 0,
        "max": 15
      },
      {
        "index": 16,
        "name": "ability_7",
        "label": "Body defence",
        "value": 4,
        "min": 0,
        "max": 15
      },
      {
        "index": 17,
        "name": "ability_8",
        "label": "Arms defence",
        "value": 2,
        "min": 0,
        "max": 15
      },
      {
        "index": 18,
        "name": "ability_9",
        "label": "Legs defence",
        "value": 2,
        "min": 0,
        "max": 15
      },
      {
        "index": 19,
        "name": "ability_10",
        "label": "Flying defence",
        "value": 2,
        "min": 0,
        "max": 15
      },
      {
        "index": 20,
        "name": "field_20",
        "label": null,
        "value": 2,
        "min": 0,
        "max": 7
      },
      {
        "index": 21,
        "name": "field_21",
        "label": null,
        "value": 7,
        "min": 0,
        "max": 31
      },
      {
        "index": 22,
        "name": "field_22",
        "label": null,
        "value": 1,
        "min": 0,
        "max": 7
      },
      {
        "index": 23,
        "name": "field_23",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 7
      },
      {
        "index": 24,
        "name": "field_24",
        "label": null,
        "value": 3,
        "min": 0,
        "max": 15
      },
      {
        "index": 25,
        "name": "field_25",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 7
      },
      {
        "index": 26,
        "name": "field_26",
        "label": null,
        "value": 1,
        "min": 0,
        "max": 7
      },
      {
        "index": 27,
        "name": "field_27",
        "label": null,
        "value": 70,
        "min": 0,
        "max": 511
      },
      {
        "index": 28,
        "name": "field_28",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 15
      },
      {
        "index": 29,
        "name": "field_29",
        "label": null,
        "value": 3,
        "min": 0,
        "max": 15
      },
      {
        "index": 30,
        "name": "field_30",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 511
      },
      {
        "index": 31,
        "name": "field_31",
        "label": null,
        "value": 1,
        "min": 0,
        "max": 15
      },
      {
        "index": 32,
        "name": "field_32",
        "label": null,
        "value": 1,
        "min": 0,
        "max": 7
      },
      {
        "index": 33,
        "name": "field_33",
        "label": null,
        "value": 2,
        "min": 0,
        "max": 7
      },
      {
        "index": 34,
        "name": "field_34",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 15
      },
      {
        "index": 35,
        "name": "field_35",
        "label": null,
        "value": 3,
        "min": 0,
        "max": 15
      },
      {
        "index": 36,
        "name": "field_36",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 7
      },
      {
        "index": 37,
        "name": "rival_1",
        "label": null,
        "value": 2305,
        "min": 0,
        "max": 4095
      },
      {
        "index": 38,
        "name": "rival_2",
        "label": null,
        "value": 257,
        "min": 0,
        "max": 4095
      },
      {
        "index": 39,
        "name": "rival_3",
        "label": null,
        "value": 1,
        "min": 0,
        "max": 4095
      },
      {
        "index": 40,
        "name": "partner",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 4095
      },
      {
        "index": 41,
        "name": "rival_1_kind",
        "label": null,
        "value": 1,
        "min": 0,
        "max": 7
      },
      {
        "index": 42,
        "name": "rival_2_kind",
        "label": null,
        "value": 3,
        "min": 0,
        "max": 7
      },
      {
        "index": 43,
        "name": "rival_3_kind",
        "label": null,
        "value": 3,
        "min": 0,
        "max": 7
      },
      {
        "index": 44,
        "name": "partner_kind",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 7
      },
      {
        "index": 45,
        "name": "flags",
        "label": null,
        "value": 44050441,
        "min": 0,
        "max": 4294967295
      },
      {
        "index": 46,
        "name": "field_46",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 1
      },
      {
        "index": 47,
        "name": "field_47",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 1
      },
      {
        "index": 48,
        "name": "field_48",
        "label": null,
        "value": 0,
        "min": 0,
        "max": 15
      }
    ]
  },
  "moveset": {
    "style": "Wrestling",
    "fileId": 508,
    "slots": [
      {
        "slot": 1,
        "category": "Front grapple weak (A)",
        "move": "Slap",
        "named": true,
        "damage": 6,
        "animationFile": 13173,
        "opponentAnimation": {
          "file": 13174,
          "turn": 512,
          "distance": 63,
          "status": "likely"
        }
      },
      {
        "slot": 2,
        "category": "Front grapple weak (A)",
        "move": "Snapmare",
        "named": true,
        "damage": 10,
        "animationFile": 13219,
        "opponentAnimation": {
          "file": 13220,
          "turn": 512,
          "distance": 63,
          "status": "likely"
        }
      },
      {
        "slot": 3,
        "category": "Front grapple weak (A)",
        "move": "Eye rake",
        "named": true,
        "damage": 6,
        "animationFile": 13185,
        "opponentAnimation": {
          "file": 13186,
          "turn": 512,
          "distance": 63,
          "status": "likely"
        }
      },
      {
        "slot": 4,
        "category": "Front grapple weak (A)",
        "move": "Scoop Slam",
        "named": true,
        "damage": 10,
        "animationFile": 13215,
        "opponentAnimation": {
          "file": 13216,
          "turn": 512,
          "distance": 63,
          "status": "likely"
        }
      },
      {
        "slot": 5,
        "category": "Weak grapple (B)",
        "move": "Headlock Takedown",
        "named": true,
        "damage": 15,
        "animationFile": 13443,
        "opponentAnimation": {
          "file": 13444,
          "turn": 512,
          "distance": 63,
          "status": "likely"
        }
      },
      {
        "slot": 10,
        "category": "Weak grapple (B)",
        "move": "Shoulder Thrusts",
        "named": true,
        "damage": 12,
        "animationFile": 13965,
        "opponentAnimation": {
          "file": 13966,
          "turn": 512,
          "distance": 63,
          "status": "likely"
        }
      },
      {
        "slot": 15,
        "category": "Weak grapple (B)",
        "move": "Suplex",
        "named": true,
        "damage": 15,
        "animationFile": 13235,
        "opponentAnimation": {
          "file": 13236,
          "turn": 512,
          "distance": 63,
          "status": "likely"
        }
      },
      {
        "slot": 20,
        "category": "Weak grapple (B)",
        "move": "Piledriver 02",
        "named": true,
        "damage": 15,
        "animationFile": 13273,
        "opponentAnimation": {
          "file": 13274,
          "turn": 512,
          "distance": 63,
          "status": "likely"
        }
      },
      {
        "slot": 25,
        "category": "Front grapple strong",
        "move": "Headlock",
        "named": true,
        "damage": 10,
        "animationFile": 13779,
        "opponentAnimation": {
          "file": 13780,
          "turn": 512,
          "distance": 63,
          "status": "likely"
        }
      },
      {
        "slot": 30,
        "category": "Front grapple strong",
        "move": "Hip Throw",
        "named": true,
        "damage": 15,
        "animationFile": 13355,
        "opponentAnimation": {
          "file": 13356,
          "turn": 512,
          "distance": 63,
          "status": "likely"
        }
      },
      {
        "slot": 35,
        "category": "Front grapple strong",
        "move": "Back Body Flip",
        "named": true,
        "damage": 15,
        "animationFile": 13363,
        "opponentAnimation": {
          "file": 13364,
          "turn": 512,
          "distance": 63,
          "status": "likely"
        }
      },
      {
        "slot": 40,
        "category": "Front grapple strong",
        "move": "Jawbreaker",
        "named": true,
        "damage": 10,
        "animationFile": 13509,
        "opponentAnimation": {
          "file": 13510,
          "turn": 512,
          "distance": 63,
          "status": "likely"
        }
      },
      {
        "slot": 45,
        "category": "Front grapple strong",
        "move": "Knee Strikes 01",
        "named": true,
        "damage": 10,
        "animationFile": 13333,
        "opponentAnimation": {
          "file": 13334,
          "turn": 512,
          "distance": 63,
          "status": "likely"
        }
      },
      {
        "slot": 50,
        "category": "Front grapple strong",
        "move": "Standing Clothesline",
        "named": true,
        "damage": 18,
        "animationFile": 13381,
        "opponentAnimation": {
          "file": 13382,
          "turn": 512,
          "distance": 63,
          "status": "likely"
        }
      },
      {
        "slot": 55,
        "category": "Front grapple strong",
        "move": "Shoulder Breaker Thrust",
        "named": true,
        "damage": 15,
        "animationFile": 13943,
        "opponentAnimation": {
          "file": 13944,
          "turn": 512,
          "distance": 63,
          "status": "likely"
        }
      },
      {
        "slot": 60,
        "category": "Front grapple strong",
        "move": "Manhattan Drop",
        "named": true,
        "damage": 20,
        "animationFile": 13841,
        "opponentAnimation": {
          "file": 13842,
          "turn": 512,
          "distance": 63,
          "status": "likely"
        }
      },
      {
        "slot": 70,
        "category": "Front grapple special",
        "move": "Stone Cold Stunner",
        "named": true,
        "damage": 40,
        "animationFile": 14318,
        "opponentAnimation": {
          "file": 14319,
          "turn": 512,
          "distance": 63,
          "status": "likely"
        }
      },
      {
        "slot": 71,
        "category": "Combo strike, spinning back hand",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 72,
        "category": "Front grapple special",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 73,
        "category": "Back grapple weak",
        "move": "Falling Back Drop",
        "named": true,
        "damage": 25,
        "animationFile": 14380,
        "opponentAnimation": {
          "file": 14381,
          "turn": 0,
          "distance": 16,
          "status": "hypothesis"
        }
      },
      {
        "slot": 74,
        "category": "Back grapple weak",
        "move": "Falling Back Drop",
        "named": true,
        "damage": 25,
        "animationFile": 14380,
        "opponentAnimation": {
          "file": 14381,
          "turn": 0,
          "distance": 16,
          "status": "hypothesis"
        }
      },
      {
        "slot": 75,
        "category": "Back grapple weak",
        "move": "Forearm Smash",
        "named": true,
        "damage": 18,
        "animationFile": 14440,
        "opponentAnimation": {
          "file": 14441,
          "turn": 0,
          "distance": 16,
          "status": "hypothesis"
        }
      },
      {
        "slot": 76,
        "category": "Back grapple weak",
        "move": "Forearm Smash",
        "named": true,
        "damage": 18,
        "animationFile": 14440,
        "opponentAnimation": {
          "file": 14441,
          "turn": 0,
          "distance": 16,
          "status": "hypothesis"
        }
      },
      {
        "slot": 77,
        "category": "Back grapple strong",
        "move": "School Boy",
        "named": true,
        "damage": 23,
        "animationFile": 14414,
        "opponentAnimation": {
          "file": 14415,
          "turn": 0,
          "distance": 16,
          "status": "hypothesis"
        }
      },
      {
        "slot": 78,
        "category": "Back grapple strong",
        "move": "School Boy",
        "named": true,
        "damage": 23,
        "animationFile": 14414,
        "opponentAnimation": {
          "file": 14415,
          "turn": 0,
          "distance": 16,
          "status": "hypothesis"
        }
      },
      {
        "slot": 79,
        "category": "Back grapple strong",
        "move": "Big Clothesline",
        "named": true,
        "damage": 20,
        "animationFile": 14482,
        "opponentAnimation": {
          "file": 14483,
          "turn": 0,
          "distance": 16,
          "status": "hypothesis"
        }
      },
      {
        "slot": 80,
        "category": "Back grapple strong",
        "move": "Big Clothesline",
        "named": true,
        "damage": 20,
        "animationFile": 14482,
        "opponentAnimation": {
          "file": 14483,
          "turn": 0,
          "distance": 16,
          "status": "hypothesis"
        }
      },
      {
        "slot": 81,
        "category": "Back grapple special",
        "move": "Rear Naked Choke",
        "named": true,
        "damage": 15,
        "animationFile": 14618,
        "opponentAnimation": {
          "file": 14619,
          "turn": 0,
          "distance": 16,
          "status": "hypothesis"
        }
      },
      {
        "slot": 82,
        "category": "Combo strike, overhand slap",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 83,
        "category": "Back grapple special",
        "move": "Rear Naked Choke",
        "named": true,
        "damage": 15,
        "animationFile": 14618,
        "opponentAnimation": {
          "file": 14619,
          "turn": 0,
          "distance": 16,
          "status": "hypothesis"
        }
      },
      {
        "slot": 84,
        "category": "Back grapple counter weak",
        "move": "Counter Elbow Strike",
        "named": true,
        "damage": 8,
        "animationFile": 14763,
        "opponentAnimation": null
      },
      {
        "slot": 85,
        "category": "Back grapple counter weak",
        "move": "Counter Groin Kick",
        "named": true,
        "damage": 8,
        "animationFile": 14761,
        "opponentAnimation": null
      },
      {
        "slot": 86,
        "category": "Irish whip front grapple weak",
        "move": "Monkey Toss",
        "named": true,
        "damage": 0,
        "animationFile": 14886,
        "opponentAnimation": null
      },
      {
        "slot": 88,
        "category": "Irish whip front grapple weak",
        "move": "Back Toss 02",
        "named": true,
        "damage": 0,
        "animationFile": 14876,
        "opponentAnimation": null
      },
      {
        "slot": 90,
        "category": "Irish whip front grapple weak",
        "move": "Sleeper Hold",
        "named": true,
        "damage": 0,
        "animationFile": 14848,
        "opponentAnimation": null
      },
      {
        "slot": 92,
        "category": "Irish whip front grapple weak",
        "move": "Lou Thesz Press Knuckle",
        "named": true,
        "damage": 0,
        "animationFile": 14982,
        "opponentAnimation": null
      },
      {
        "slot": 94,
        "category": "Irish whip front grapple special",
        "move": "Front Special Grapple",
        "named": true,
        "damage": 0,
        "animationFile": 14995,
        "opponentAnimation": null
      },
      {
        "slot": 96,
        "category": "Double team irish whip grapple",
        "move": "Double Arm Drag",
        "named": true,
        "damage": 0,
        "animationFile": 15018,
        "opponentAnimation": null
      },
      {
        "slot": 104,
        "category": "Running front grapple",
        "move": "Swinging Neck Breaker",
        "named": true,
        "damage": 15,
        "animationFile": 16724,
        "opponentAnimation": null
      },
      {
        "slot": 105,
        "category": "Running back grapple",
        "move": "Bulldog",
        "named": true,
        "damage": 15,
        "animationFile": 16754,
        "opponentAnimation": null
      },
      {
        "slot": 108,
        "category": "Front turnbuckle grapple weak",
        "move": "Shoulder Thrusts",
        "named": true,
        "damage": 5,
        "animationFile": 15572,
        "opponentAnimation": null
      },
      {
        "slot": 113,
        "category": "Front turnbuckle grapple weak",
        "move": "10 Punch",
        "named": true,
        "damage": 5,
        "animationFile": 15520,
        "opponentAnimation": null
      },
      {
        "slot": 118,
        "category": "Front turnbuckle grapple strong",
        "move": "Knee Strikes",
        "named": true,
        "damage": 5,
        "animationFile": 15562,
        "opponentAnimation": null
      },
      {
        "slot": 123,
        "category": "Front turnbuckle grapple strong",
        "move": "Mudhole Stomping",
        "named": true,
        "damage": 12,
        "animationFile": 15558,
        "opponentAnimation": null
      },
      {
        "slot": 128,
        "category": "Front turnbuckle grapple special",
        "move": "Mudhole Stomping",
        "named": true,
        "damage": 12,
        "animationFile": 15558,
        "opponentAnimation": null
      },
      {
        "slot": 129,
        "category": "Front turnbuckle grapple special",
        "move": "Mudhole Stomping",
        "named": true,
        "damage": 12,
        "animationFile": 15558,
        "opponentAnimation": null
      },
      {
        "slot": 130,
        "category": "Back turnbuckle grapple weak and strong",
        "move": "Forearm Smash",
        "named": true,
        "damage": 10,
        "animationFile": 15706,
        "opponentAnimation": null
      },
      {
        "slot": 132,
        "category": "Back turnbuckle grapple weak and strong",
        "move": "Forearm Smash",
        "named": true,
        "damage": 10,
        "animationFile": 15706,
        "opponentAnimation": null
      },
      {
        "slot": 134,
        "category": "Back turnbuckle grapple weak and strong",
        "move": "Super Back Drop",
        "named": true,
        "damage": 28,
        "animationFile": 15698,
        "opponentAnimation": null
      },
      {
        "slot": 136,
        "category": "Back turnbuckle grapple weak and strong",
        "move": "Super Back Drop",
        "named": true,
        "damage": 28,
        "animationFile": 15698,
        "opponentAnimation": null
      },
      {
        "slot": 138,
        "category": "Back turnbuckle grapple special",
        "move": "Super Back Drop",
        "named": true,
        "damage": 28,
        "animationFile": 15698,
        "opponentAnimation": null
      },
      {
        "slot": 139,
        "category": "Back turnbuckle grapple special",
        "move": "Super Back Drop",
        "named": true,
        "damage": 28,
        "animationFile": 15698,
        "opponentAnimation": null
      },
      {
        "slot": 141,
        "category": "Turnbuckle front counter grapple",
        "move": "Throw",
        "named": true,
        "damage": 20,
        "animationFile": 15720,
        "opponentAnimation": null
      },
      {
        "slot": 142,
        "category": "Turnbuckle back counter grapple",
        "move": "Super Back Drop",
        "named": true,
        "damage": 22,
        "animationFile": 15724,
        "opponentAnimation": null
      },
      {
        "slot": 145,
        "category": "Ringside grapple to apron",
        "move": "Club to Chest",
        "named": true,
        "damage": 10,
        "animationFile": 16827,
        "opponentAnimation": null
      },
      {
        "slot": 146,
        "category": "Ringside grapple to apron",
        "move": "Suplex to Inside",
        "named": true,
        "damage": 15,
        "animationFile": 16825,
        "opponentAnimation": null
      },
      {
        "slot": 147,
        "category": "Ringside grapple to apron",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 148,
        "category": "Apron counter grapple from apron",
        "move": "Suplex Reverse",
        "named": true,
        "damage": 0,
        "animationFile": 16831,
        "opponentAnimation": null
      },
      {
        "slot": 149,
        "category": "Apron strong grapple from apron",
        "move": "Guillotine",
        "named": true,
        "damage": 15,
        "animationFile": 16839,
        "opponentAnimation": null
      },
      {
        "slot": 150,
        "category": "Apron strong grapple from apron",
        "move": "Guillotine Drop",
        "named": true,
        "damage": 15,
        "animationFile": 16837,
        "opponentAnimation": null
      },
      {
        "slot": 151,
        "category": "Apron special grapple from apron",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 152,
        "category": "Ringside counter grapple from apron",
        "move": "Suplex Reversal to Inside",
        "named": true,
        "damage": 15,
        "animationFile": 16859,
        "opponentAnimation": null
      },
      {
        "slot": 153,
        "category": "Test of strength",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 155,
        "category": "Special ground grapple facing up, head",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 156,
        "category": "Special ground grapple facing down, head",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 157,
        "category": "Special ground grapple facing up, feet",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 158,
        "category": "Special ground grapple facing down, feet",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 163,
        "category": "Double team front grapple",
        "move": "Double Suplex",
        "named": true,
        "damage": 30,
        "animationFile": 16882,
        "opponentAnimation": null
      },
      {
        "slot": 164,
        "category": "Double team back grapple",
        "move": "Double Atomic Drop",
        "named": true,
        "damage": 30,
        "animationFile": 16900,
        "opponentAnimation": null
      },
      {
        "slot": 165,
        "category": "Double team sandwich grapple",
        "move": "Double Piledriver",
        "named": true,
        "damage": 30,
        "animationFile": 16909,
        "opponentAnimation": null
      },
      {
        "slot": 168,
        "category": "Double team reversals, counter attack",
        "move": "Punching Reversal",
        "named": true,
        "damage": 10,
        "animationFile": 16918,
        "opponentAnimation": null
      },
      {
        "slot": 172,
        "category": "Standing weak arm striking",
        "move": "Body Punch",
        "named": true,
        "damage": 2,
        "animationFile": 13095,
        "opponentAnimation": null
      },
      {
        "slot": 173,
        "category": "Standing weak arm striking",
        "move": "Elbow Strike",
        "named": true,
        "damage": 2,
        "animationFile": 13093,
        "opponentAnimation": null
      },
      {
        "slot": 174,
        "category": "Standing weak leg striking",
        "move": "Front Kick 01",
        "named": true,
        "damage": 3,
        "animationFile": 13116,
        "opponentAnimation": null
      },
      {
        "slot": 175,
        "category": "Standing weak leg striking",
        "move": "Front Kick 05",
        "named": true,
        "damage": 3,
        "animationFile": 13120,
        "opponentAnimation": null
      },
      {
        "slot": 176,
        "category": "Strong striking",
        "move": "Front Kick 05",
        "named": true,
        "damage": 3,
        "animationFile": 13120,
        "opponentAnimation": null
      },
      {
        "slot": 177,
        "category": "Strong striking",
        "move": "Austin Punch",
        "named": true,
        "damage": 5,
        "animationFile": 15198,
        "opponentAnimation": null
      },
      {
        "slot": 178,
        "category": "Strong striking",
        "move": "Front Kick 05",
        "named": true,
        "damage": 3,
        "animationFile": 13120,
        "opponentAnimation": null
      },
      {
        "slot": 179,
        "category": "Strong striking",
        "move": "Front Kick 05",
        "named": true,
        "damage": 3,
        "animationFile": 13120,
        "opponentAnimation": null
      },
      {
        "slot": 180,
        "category": "Counter punch",
        "move": "Strong Attack [D-Pad/B]",
        "named": true,
        "damage": 0,
        "animationFile": 15346,
        "opponentAnimation": null
      },
      {
        "slot": 181,
        "category": "Special counter punch",
        "move": "Front Special Grapple",
        "named": true,
        "damage": 0,
        "animationFile": 15402,
        "opponentAnimation": null
      },
      {
        "slot": 182,
        "category": "Enzuigiri kick reversal",
        "move": null,
        "named": true,
        "damage": 15,
        "animationFile": 15454,
        "opponentAnimation": null
      },
      {
        "slot": 183,
        "category": "Counter kick",
        "move": "Pushing Takedown Counter",
        "named": true,
        "damage": 8,
        "animationFile": 15416,
        "opponentAnimation": null
      },
      {
        "slot": 184,
        "category": "Counter kick",
        "move": "Manhattan Drop Counter",
        "named": true,
        "damage": 12,
        "animationFile": 15422,
        "opponentAnimation": null
      },
      {
        "slot": 185,
        "category": "Special counter kick",
        "move": "Counter Stunner",
        "named": true,
        "damage": 40,
        "animationFile": 15450,
        "opponentAnimation": null
      },
      {
        "slot": 186,
        "category": "Strong striking",
        "move": "Diving Clothesline",
        "named": true,
        "damage": 6,
        "animationFile": 15154,
        "opponentAnimation": null
      },
      {
        "slot": 188,
        "category": "Strong striking",
        "move": "Austin Punch",
        "named": true,
        "damage": 5,
        "animationFile": 15198,
        "opponentAnimation": null
      },
      {
        "slot": 190,
        "category": "Strong striking",
        "move": "Standing Clothesline 01",
        "named": true,
        "damage": 5,
        "animationFile": 15030,
        "opponentAnimation": null
      },
      {
        "slot": 192,
        "category": "Running attack, opponent standing",
        "move": "Shoulder Block",
        "named": true,
        "damage": 9,
        "animationFile": 15256,
        "opponentAnimation": null
      },
      {
        "slot": 194,
        "category": "Running attack, opponent standing",
        "move": "Back Elbow Smash 01",
        "named": true,
        "damage": 9,
        "animationFile": 15265,
        "opponentAnimation": null
      },
      {
        "slot": 196,
        "category": "Running attack, opponent standing",
        "move": "Clothesline R 01",
        "named": true,
        "damage": 10,
        "animationFile": 15206,
        "opponentAnimation": null
      },
      {
        "slot": 198,
        "category": "Running attack, opponent standing",
        "move": "Kitchen Sink 01",
        "named": true,
        "damage": 11,
        "animationFile": 15214,
        "opponentAnimation": null
      },
      {
        "slot": 200,
        "category": "Running attack, opponent in the corner",
        "move": "Clothesline R 01",
        "named": true,
        "damage": 10,
        "animationFile": 15206,
        "opponentAnimation": null
      },
      {
        "slot": 202,
        "category": "Running attack, opponent in the corner",
        "move": "Back Elbow Smash 01",
        "named": true,
        "damage": 9,
        "animationFile": 15265,
        "opponentAnimation": null
      },
      {
        "slot": 204,
        "category": "Running attack, opponent in the corner",
        "move": "Shoulder Block",
        "named": true,
        "damage": 9,
        "animationFile": 15256,
        "opponentAnimation": null
      },
      {
        "slot": 205,
        "category": "Strong striking",
        "move": "Back Elbow",
        "named": true,
        "damage": 5,
        "animationFile": 15166,
        "opponentAnimation": null
      },
      {
        "slot": 207,
        "category": "Irish whip to corner counter",
        "move": "Boot to Face",
        "named": true,
        "damage": 3,
        "animationFile": 15341,
        "opponentAnimation": null
      },
      {
        "slot": 208,
        "category": "Evasion",
        "move": "Roll",
        "named": true,
        "damage": 0,
        "animationFile": 15320,
        "opponentAnimation": null
      },
      {
        "slot": 209,
        "category": "Standing ground attack",
        "move": "Austin Elbow Drop",
        "named": true,
        "damage": 3,
        "animationFile": 16545,
        "opponentAnimation": null
      },
      {
        "slot": 210,
        "category": "Standing ground attack",
        "move": "Stomp 02",
        "named": true,
        "damage": 3,
        "animationFile": 16523,
        "opponentAnimation": null
      },
      {
        "slot": 211,
        "category": "Running ground attack",
        "move": "Austin Elbow Drop",
        "named": true,
        "damage": 6,
        "animationFile": 16561,
        "opponentAnimation": null
      },
      {
        "slot": 212,
        "category": "Running ground attack",
        "move": "Austin Elbow Drop",
        "named": true,
        "damage": 6,
        "animationFile": 16561,
        "opponentAnimation": null
      },
      {
        "slot": 213,
        "category": "Sitting ground attack",
        "move": "Kick",
        "named": true,
        "damage": 4,
        "animationFile": 16171,
        "opponentAnimation": null
      },
      {
        "slot": 214,
        "category": "Sitting ground attack",
        "move": "Double Axe Handle",
        "named": true,
        "damage": 5,
        "animationFile": 16214,
        "opponentAnimation": null
      },
      {
        "slot": 215,
        "category": "Running ground attack",
        "move": "Stomp",
        "named": true,
        "damage": 4,
        "animationFile": 16554,
        "opponentAnimation": null
      },
      {
        "slot": 216,
        "category": "Running ground attack",
        "move": "Stomp",
        "named": true,
        "damage": 4,
        "animationFile": 16554,
        "opponentAnimation": null
      },
      {
        "slot": 217,
        "category": "Recovering attack",
        "move": "Rising Clothesline",
        "named": true,
        "damage": 5,
        "animationFile": 15727,
        "opponentAnimation": null
      },
      {
        "slot": 218,
        "category": "Apron attack to inside",
        "move": "Middle Kick",
        "named": true,
        "damage": 3,
        "animationFile": 16861,
        "opponentAnimation": null
      },
      {
        "slot": 219,
        "category": "Apron attack to outside",
        "move": "Strong Kick",
        "named": true,
        "damage": 2,
        "animationFile": 16864,
        "opponentAnimation": null
      },
      {
        "slot": 222,
        "category": "Kick, stomp",
        "move": "Stomp",
        "named": true,
        "damage": 2,
        "animationFile": 16866,
        "opponentAnimation": null
      },
      {
        "slot": 223,
        "category": "Sliding attack, stomp",
        "move": "Stomp",
        "named": true,
        "damage": 2,
        "animationFile": 16868,
        "opponentAnimation": null
      },
      {
        "slot": 224,
        "category": "Entry way taunt",
        "move": "NONE",
        "named": true,
        "damage": 0,
        "animationFile": 17322,
        "opponentAnimation": null
      },
      {
        "slot": 225,
        "category": "Walking moves",
        "move": "Austin",
        "named": true,
        "damage": 0,
        "animationFile": 17513,
        "opponentAnimation": null
      },
      {
        "slot": 226,
        "category": "In-ring entrance taunt",
        "move": "Austin",
        "named": true,
        "damage": 0,
        "animationFile": 17358,
        "opponentAnimation": null
      },
      {
        "slot": 227,
        "category": "Standing taunts, Angle 001 to taunt 067",
        "move": "Austin 01",
        "named": true,
        "damage": 0,
        "animationFile": 17400,
        "opponentAnimation": null
      },
      {
        "slot": 228,
        "category": "Standing taunts, Angle 001 to taunt 067",
        "move": "Austin 01",
        "named": true,
        "damage": 0,
        "animationFile": 17400,
        "opponentAnimation": null
      },
      {
        "slot": 229,
        "category": "Standing taunts, Angle 001 to taunt 067",
        "move": "Austin 01",
        "named": true,
        "damage": 0,
        "animationFile": 17400,
        "opponentAnimation": null
      },
      {
        "slot": 230,
        "category": "Standing taunts, Angle 001 to taunt 067",
        "move": "Austin 02",
        "named": true,
        "damage": 0,
        "animationFile": 17401,
        "opponentAnimation": null
      },
      {
        "slot": 231,
        "category": "Ducking taunts, Austin to taunt 009",
        "move": "Austin",
        "named": true,
        "damage": 0,
        "animationFile": 17497,
        "opponentAnimation": null
      },
      {
        "slot": 232,
        "category": "Corner taunt, Austin to taunt 006",
        "move": "Austin",
        "named": true,
        "damage": 0,
        "animationFile": 17504,
        "opponentAnimation": null
      },
      {
        "slot": 233,
        "category": "Turnbuckle taunts, Venis 009",
        "move": "Taunt 005",
        "named": true,
        "damage": 0,
        "animationFile": 17147,
        "opponentAnimation": null
      },
      {
        "slot": 234,
        "category": "Apron taunts, Michaels 006",
        "move": "Taunt 001",
        "named": true,
        "damage": 0,
        "animationFile": 17153,
        "opponentAnimation": null
      },
      {
        "slot": 235,
        "category": "Standing taunts, Angle 001 to taunt 067",
        "move": "Austin 03",
        "named": true,
        "damage": 0,
        "animationFile": 17467,
        "opponentAnimation": null
      },
      {
        "slot": 236,
        "category": "Upper body facing up ground grapple",
        "move": "Head Pound",
        "named": true,
        "damage": 2,
        "animationFile": 15909,
        "opponentAnimation": null
      },
      {
        "slot": 238,
        "category": "Upper body facing down ground grapple",
        "move": "Sitting Reverse Armbar",
        "named": true,
        "damage": 5,
        "animationFile": 15975,
        "opponentAnimation": null
      },
      {
        "slot": 240,
        "category": "Lower body facing up ground grapple",
        "move": "Groin Knee Drop",
        "named": true,
        "damage": 8,
        "animationFile": 16422,
        "opponentAnimation": null
      },
      {
        "slot": 242,
        "category": "Lower body facing down ground grapple",
        "move": "Knee Stomp",
        "named": true,
        "damage": 7,
        "animationFile": 16502,
        "opponentAnimation": null
      },
      {
        "slot": 244,
        "category": "Upper body sitting up ground grapple",
        "move": "Sleeper Hold",
        "named": true,
        "damage": 8,
        "animationFile": 16053,
        "opponentAnimation": null
      },
      {
        "slot": 246,
        "category": "Upper body sitting down ground grapple",
        "move": "Camel Clutch",
        "named": true,
        "damage": 5,
        "animationFile": 16143,
        "opponentAnimation": null
      },
      {
        "slot": 248,
        "category": "Lower body grapple sitting up, leg crush and elbow drop",
        "move": null,
        "named": true,
        "damage": 10,
        "animationFile": 17314,
        "opponentAnimation": null
      },
      {
        "slot": 250,
        "category": "Sitting down grapple feet, knee smash",
        "move": null,
        "named": true,
        "damage": 10,
        "animationFile": 17318,
        "opponentAnimation": null
      },
      {
        "slot": 252,
        "category": "Armbar reversal",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 253,
        "category": "Armbar double reversal",
        "move": "Triangle Hold",
        "named": true,
        "damage": 5,
        "animationFile": 16268,
        "opponentAnimation": null
      },
      {
        "slot": 254,
        "category": "Rear naked choke",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 255,
        "category": "Rear naked choke reversal",
        "move": "Ebi",
        "named": true,
        "damage": 10,
        "animationFile": 16288,
        "opponentAnimation": null
      },
      {
        "slot": 256,
        "category": "Flying attack, standing opponent",
        "move": "Double Axe Handle",
        "named": true,
        "damage": 15,
        "animationFile": 16566,
        "opponentAnimation": null
      },
      {
        "slot": 257,
        "category": "Flying attack, standing opponent",
        "move": "Flying Clothesline",
        "named": true,
        "damage": 20,
        "animationFile": 16572,
        "opponentAnimation": null
      },
      {
        "slot": 261,
        "category": "Flying attack, strong laying opponent",
        "move": "Back Elbow Drop",
        "named": true,
        "damage": 25,
        "animationFile": 16635,
        "opponentAnimation": null
      },
      {
        "slot": 262,
        "category": "Flying attack, strong laying opponent",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 263,
        "category": "Flying attack, standing opponent",
        "move": "Double Axe Handle",
        "named": true,
        "damage": 15,
        "animationFile": 16566,
        "opponentAnimation": null
      },
      {
        "slot": 264,
        "category": "Flying attack, strong laying opponent",
        "move": "Body Splash",
        "named": true,
        "damage": 25,
        "animationFile": 16602,
        "opponentAnimation": null
      },
      {
        "slot": 265,
        "category": "Running diving attack",
        "move": "Baseball Slide",
        "named": true,
        "damage": 20,
        "animationFile": 16800,
        "opponentAnimation": null
      },
      {
        "slot": 266,
        "category": "Running diving attack",
        "move": "Baseball Slide",
        "named": true,
        "damage": 20,
        "animationFile": 16800,
        "opponentAnimation": null
      },
      {
        "slot": 267,
        "category": "Diving taunt",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 268,
        "category": "Flying attack to outside",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 269,
        "category": "Rope inside attack",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 270,
        "category": "Turnbuckle inside attack",
        "move": "Diving Elbow",
        "named": true,
        "damage": 15,
        "animationFile": 16817,
        "opponentAnimation": null
      },
      {
        "slot": 271,
        "category": "Flying attack from apron",
        "move": "Dropping Elbow",
        "named": true,
        "damage": 12,
        "animationFile": 16820,
        "opponentAnimation": null
      },
      {
        "slot": 272,
        "category": "Running flying attack from apron",
        "move": "Diving Elbow",
        "named": true,
        "damage": 20,
        "animationFile": 16822,
        "opponentAnimation": null
      },
      {
        "slot": 273,
        "category": "Flying attack to ring from apron, standing opponent",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 274,
        "category": "Flying attack to ring from apron, laying opponent",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 275,
        "category": "Flying attack to ring from apron, standing opponent",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 278,
        "category": "Rebound flying attack",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 279,
        "category": "Double team attack, opponent on shoulders",
        "move": "Doomsday Device",
        "named": true,
        "damage": 30,
        "animationFile": 16940,
        "opponentAnimation": null
      },
      {
        "slot": 280,
        "category": "Double team attack, opponent on shoulders",
        "move": "Doomsday Device",
        "named": true,
        "damage": 30,
        "animationFile": 16940,
        "opponentAnimation": null
      },
      {
        "slot": 281,
        "category": "Double team attack to ring for the doomsday device",
        "move": null,
        "named": false,
        "damage": 0,
        "animationFile": null,
        "opponentAnimation": null
      },
      {
        "slot": 287,
        "category": "Weak grapple (B)",
        "move": "Piledriver 04",
        "named": true,
        "damage": 18,
        "animationFile": 13277,
        "opponentAnimation": {
          "file": 13278,
          "turn": 512,
          "distance": 63,
          "status": "likely"
        }
      }
    ]
  },
  "look": {
    "costumes": [
      {
        "costume": 1,
        "rosterIndex": 4,
        "female": false,
        "costumeSet": 1,
        "portrait": {
          "file": 17844,
          "width": 64,
          "height": 64
        },
        "palette": [
          "#000000",
          "#313131",
          "#dedede",
          "#ad1818",
          "#314ab5",
          "#087b31",
          "#e79400",
          "#de4a21",
          "#7b2184",
          "#bd21bd",
          "#c68c08",
          "#4a4a4a",
          "#d6d6e7",
          "#ce5a5a",
          "#6b8cd6",
          "#299c63",
          "#e7b552",
          "#de6b42",
          "#a563b5",
          "#bd5a9c",
          "#c6ad29",
          "#313931",
          "#e7e7d6",
          "#631008",
          "#31295a",
          "#084229",
          "#733108",
          "#7b1810",
          "#522152",
          "#6b184a",
          "#a58c08",
          "#bdbdd6"
        ],
        "fields": {
          "body_type": {
            "label": "Build",
            "group": "Body",
            "value": 10,
            "display": "STEVE AUSTIN",
            "range": [
              0,
              12
            ]
          },
          "head_shape": {
            "label": "Head shape",
            "group": "Head",
            "value": 6,
            "display": "Style 6",
            "range": [
              0,
              6
            ]
          },
          "face_number": {
            "label": "Face",
            "group": "Head",
            "value": 1,
            "display": "Style 1",
            "range": [
              0,
              126
            ]
          },
          "skin_color": {
            "label": "Skin colour",
            "group": "Head",
            "value": 0,
            "display": "Style 0",
            "range": [
              0,
              7
            ]
          },
          "hair_type": {
            "label": "Hair style",
            "group": "Head",
            "value": 0,
            "display": "Style 0",
            "range": [
              0,
              21
            ]
          },
          "hair_color": {
            "label": "Hair colour",
            "group": "Head",
            "value": 0,
            "display": "Style 0",
            "range": [
              0,
              7
            ]
          },
          "front_hair": {
            "label": "Front hair",
            "group": "Head",
            "value": 0,
            "display": "Style 0",
            "range": [
              0,
              63
            ]
          },
          "facial_hair": {
            "label": "Facial hair",
            "group": "Head",
            "value": 1,
            "display": "Style 1",
            "range": [
              0,
              31
            ]
          },
          "masks_etc": {
            "label": "Mask",
            "group": "Head",
            "value": 0,
            "display": "None",
            "range": [
              0,
              31
            ]
          },
          "hats_caps": {
            "label": "Hat",
            "group": "Head",
            "value": 0,
            "display": "None",
            "range": [
              0,
              9
            ]
          },
          "hats_caps_color": {
            "label": "Hat colour",
            "group": "Head",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "ring_attire": {
            "label": "Ring attire",
            "group": "Attire",
            "value": 0,
            "display": "Style 0",
            "range": [
              0,
              127
            ]
          },
          "ring_attire_color_1": {
            "label": "Ring attire colour 1",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "ring_attire_color_2": {
            "label": "Ring attire colour 2",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "upper_attire": {
            "label": "Upper attire",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              124
            ]
          },
          "upper_attire_color_1": {
            "label": "Upper attire colour 1",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "upper_attire_color_2": {
            "label": "Upper attire colour 2",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "tattoo": {
            "label": "Tattoo",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              29
            ]
          },
          "gloves": {
            "label": "Gloves",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              7
            ]
          },
          "gloves_color": {
            "label": "Gloves colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "wristband": {
            "label": "Wristbands",
            "group": "Attire",
            "value": 1,
            "display": "Style 1",
            "range": [
              0,
              7
            ]
          },
          "wristband_color": {
            "label": "Wristbands colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "left_elbow_pad": {
            "label": "Left elbow pad",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              7
            ]
          },
          "left_elbow_pad_color": {
            "label": "Left elbow pad colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "right_elbow_pad": {
            "label": "Right elbow pad",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              7
            ]
          },
          "right_elbow_pad_color": {
            "label": "Right elbow pad colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "left_knee_pad": {
            "label": "Left knee pad",
            "group": "Attire",
            "value": 14,
            "display": "Style 14",
            "range": [
              0,
              15
            ]
          },
          "left_knee_pad_color": {
            "label": "Left knee pad colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "right_knee_pad": {
            "label": "Right knee pad",
            "group": "Attire",
            "value": 14,
            "display": "Style 14",
            "range": [
              0,
              15
            ]
          },
          "right_knee_pad_color": {
            "label": "Right knee pad colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "boots": {
            "label": "Boots",
            "group": "Attire",
            "value": 1,
            "display": "Style 1",
            "range": [
              0,
              63
            ]
          },
          "boots_color_1": {
            "label": "Boots colour 1",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "boots_color_2": {
            "label": "Boots colour 2",
            "group": "Attire",
            "value": 1,
            "display": "Colour 1",
            "range": [
              0,
              31
            ],
            "colour": "#313131"
          },
          "entrance_attire": {
            "label": "Entrance attire",
            "group": "Entrance",
            "value": 11,
            "display": "Style 11",
            "range": [
              0,
              31
            ]
          },
          "entrance_attire_color_1": {
            "label": "Entrance attire colour 1",
            "group": "Entrance",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "entrance_attire_color_2": {
            "label": "Entrance attire colour 2",
            "group": "Entrance",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          }
        }
      },
      {
        "costume": 2,
        "rosterIndex": 5,
        "female": false,
        "costumeSet": 1,
        "portrait": {
          "file": 17844,
          "width": 64,
          "height": 64
        },
        "palette": [
          "#000000",
          "#313131",
          "#dedede",
          "#ad1818",
          "#314ab5",
          "#087b31",
          "#e79400",
          "#de4a21",
          "#7b2184",
          "#bd21bd",
          "#c68c08",
          "#4a4a4a",
          "#d6d6e7",
          "#ce5a5a",
          "#6b8cd6",
          "#299c63",
          "#e7b552",
          "#de6b42",
          "#a563b5",
          "#bd5a9c",
          "#c6ad29",
          "#313931",
          "#e7e7d6",
          "#631008",
          "#31295a",
          "#084229",
          "#733108",
          "#7b1810",
          "#522152",
          "#6b184a",
          "#a58c08",
          "#bdbdd6"
        ],
        "fields": {
          "body_type": {
            "label": "Build",
            "group": "Body",
            "value": 10,
            "display": "STEVE AUSTIN",
            "range": [
              0,
              12
            ]
          },
          "head_shape": {
            "label": "Head shape",
            "group": "Head",
            "value": 6,
            "display": "Style 6",
            "range": [
              0,
              6
            ]
          },
          "face_number": {
            "label": "Face",
            "group": "Head",
            "value": 1,
            "display": "Style 1",
            "range": [
              0,
              126
            ]
          },
          "skin_color": {
            "label": "Skin colour",
            "group": "Head",
            "value": 0,
            "display": "Style 0",
            "range": [
              0,
              7
            ]
          },
          "hair_type": {
            "label": "Hair style",
            "group": "Head",
            "value": 0,
            "display": "Style 0",
            "range": [
              0,
              21
            ]
          },
          "hair_color": {
            "label": "Hair colour",
            "group": "Head",
            "value": 0,
            "display": "Style 0",
            "range": [
              0,
              7
            ]
          },
          "front_hair": {
            "label": "Front hair",
            "group": "Head",
            "value": 0,
            "display": "Style 0",
            "range": [
              0,
              63
            ]
          },
          "facial_hair": {
            "label": "Facial hair",
            "group": "Head",
            "value": 1,
            "display": "Style 1",
            "range": [
              0,
              31
            ]
          },
          "masks_etc": {
            "label": "Mask",
            "group": "Head",
            "value": 0,
            "display": "None",
            "range": [
              0,
              31
            ]
          },
          "hats_caps": {
            "label": "Hat",
            "group": "Head",
            "value": 2,
            "display": "Style 2",
            "range": [
              0,
              9
            ]
          },
          "hats_caps_color": {
            "label": "Hat colour",
            "group": "Head",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "ring_attire": {
            "label": "Ring attire",
            "group": "Attire",
            "value": 20,
            "display": "Style 20",
            "range": [
              0,
              127
            ]
          },
          "ring_attire_color_1": {
            "label": "Ring attire colour 1",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "ring_attire_color_2": {
            "label": "Ring attire colour 2",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "upper_attire": {
            "label": "Upper attire",
            "group": "Attire",
            "value": 13,
            "display": "Style 13",
            "range": [
              0,
              124
            ]
          },
          "upper_attire_color_1": {
            "label": "Upper attire colour 1",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "upper_attire_color_2": {
            "label": "Upper attire colour 2",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "tattoo": {
            "label": "Tattoo",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              29
            ]
          },
          "gloves": {
            "label": "Gloves",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              7
            ]
          },
          "gloves_color": {
            "label": "Gloves colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "wristband": {
            "label": "Wristbands",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              7
            ]
          },
          "wristband_color": {
            "label": "Wristbands colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "left_elbow_pad": {
            "label": "Left elbow pad",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              7
            ]
          },
          "left_elbow_pad_color": {
            "label": "Left elbow pad colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "right_elbow_pad": {
            "label": "Right elbow pad",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              7
            ]
          },
          "right_elbow_pad_color": {
            "label": "Right elbow pad colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "left_knee_pad": {
            "label": "Left knee pad",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              15
            ]
          },
          "left_knee_pad_color": {
            "label": "Left knee pad colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "right_knee_pad": {
            "label": "Right knee pad",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              15
            ]
          },
          "right_knee_pad_color": {
            "label": "Right knee pad colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "boots": {
            "label": "Boots",
            "group": "Attire",
            "value": 1,
            "display": "Style 1",
            "range": [
              0,
              63
            ]
          },
          "boots_color_1": {
            "label": "Boots colour 1",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "boots_color_2": {
            "label": "Boots colour 2",
            "group": "Attire",
            "value": 1,
            "display": "Colour 1",
            "range": [
              0,
              31
            ],
            "colour": "#313131"
          },
          "entrance_attire": {
            "label": "Entrance attire",
            "group": "Entrance",
            "value": 0,
            "display": "None",
            "range": [
              0,
              31
            ]
          },
          "entrance_attire_color_1": {
            "label": "Entrance attire colour 1",
            "group": "Entrance",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "entrance_attire_color_2": {
            "label": "Entrance attire colour 2",
            "group": "Entrance",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          }
        }
      },
      {
        "costume": 3,
        "rosterIndex": 6,
        "female": false,
        "costumeSet": 1,
        "portrait": {
          "file": 17844,
          "width": 64,
          "height": 64
        },
        "palette": [
          "#000000",
          "#313131",
          "#dedede",
          "#ad1818",
          "#314ab5",
          "#087b31",
          "#e79400",
          "#de4a21",
          "#7b2184",
          "#bd21bd",
          "#c68c08",
          "#4a4a4a",
          "#d6d6e7",
          "#ce5a5a",
          "#6b8cd6",
          "#299c63",
          "#e7b552",
          "#de6b42",
          "#a563b5",
          "#bd5a9c",
          "#c6ad29",
          "#313931",
          "#e7e7d6",
          "#631008",
          "#31295a",
          "#084229",
          "#733108",
          "#7b1810",
          "#522152",
          "#6b184a",
          "#a58c08",
          "#bdbdd6"
        ],
        "fields": {
          "body_type": {
            "label": "Build",
            "group": "Body",
            "value": 10,
            "display": "STEVE AUSTIN",
            "range": [
              0,
              12
            ]
          },
          "head_shape": {
            "label": "Head shape",
            "group": "Head",
            "value": 6,
            "display": "Style 6",
            "range": [
              0,
              6
            ]
          },
          "face_number": {
            "label": "Face",
            "group": "Head",
            "value": 1,
            "display": "Style 1",
            "range": [
              0,
              126
            ]
          },
          "skin_color": {
            "label": "Skin colour",
            "group": "Head",
            "value": 0,
            "display": "Style 0",
            "range": [
              0,
              7
            ]
          },
          "hair_type": {
            "label": "Hair style",
            "group": "Head",
            "value": 0,
            "display": "Style 0",
            "range": [
              0,
              21
            ]
          },
          "hair_color": {
            "label": "Hair colour",
            "group": "Head",
            "value": 0,
            "display": "Style 0",
            "range": [
              0,
              7
            ]
          },
          "front_hair": {
            "label": "Front hair",
            "group": "Head",
            "value": 0,
            "display": "Style 0",
            "range": [
              0,
              63
            ]
          },
          "facial_hair": {
            "label": "Facial hair",
            "group": "Head",
            "value": 1,
            "display": "Style 1",
            "range": [
              0,
              31
            ]
          },
          "masks_etc": {
            "label": "Mask",
            "group": "Head",
            "value": 0,
            "display": "None",
            "range": [
              0,
              31
            ]
          },
          "hats_caps": {
            "label": "Hat",
            "group": "Head",
            "value": 0,
            "display": "None",
            "range": [
              0,
              9
            ]
          },
          "hats_caps_color": {
            "label": "Hat colour",
            "group": "Head",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "ring_attire": {
            "label": "Ring attire",
            "group": "Attire",
            "value": 20,
            "display": "Style 20",
            "range": [
              0,
              127
            ]
          },
          "ring_attire_color_1": {
            "label": "Ring attire colour 1",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "ring_attire_color_2": {
            "label": "Ring attire colour 2",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "upper_attire": {
            "label": "Upper attire",
            "group": "Attire",
            "value": 38,
            "display": "Style 38",
            "range": [
              0,
              124
            ]
          },
          "upper_attire_color_1": {
            "label": "Upper attire colour 1",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "upper_attire_color_2": {
            "label": "Upper attire colour 2",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "tattoo": {
            "label": "Tattoo",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              29
            ]
          },
          "gloves": {
            "label": "Gloves",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              7
            ]
          },
          "gloves_color": {
            "label": "Gloves colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "wristband": {
            "label": "Wristbands",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              7
            ]
          },
          "wristband_color": {
            "label": "Wristbands colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "left_elbow_pad": {
            "label": "Left elbow pad",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              7
            ]
          },
          "left_elbow_pad_color": {
            "label": "Left elbow pad colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "right_elbow_pad": {
            "label": "Right elbow pad",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              7
            ]
          },
          "right_elbow_pad_color": {
            "label": "Right elbow pad colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "left_knee_pad": {
            "label": "Left knee pad",
            "group": "Attire",
            "value": 13,
            "display": "Style 13",
            "range": [
              0,
              15
            ]
          },
          "left_knee_pad_color": {
            "label": "Left knee pad colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "right_knee_pad": {
            "label": "Right knee pad",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              15
            ]
          },
          "right_knee_pad_color": {
            "label": "Right knee pad colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "boots": {
            "label": "Boots",
            "group": "Attire",
            "value": 1,
            "display": "Style 1",
            "range": [
              0,
              63
            ]
          },
          "boots_color_1": {
            "label": "Boots colour 1",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "boots_color_2": {
            "label": "Boots colour 2",
            "group": "Attire",
            "value": 1,
            "display": "Colour 1",
            "range": [
              0,
              31
            ],
            "colour": "#313131"
          },
          "entrance_attire": {
            "label": "Entrance attire",
            "group": "Entrance",
            "value": 0,
            "display": "None",
            "range": [
              0,
              31
            ]
          },
          "entrance_attire_color_1": {
            "label": "Entrance attire colour 1",
            "group": "Entrance",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "entrance_attire_color_2": {
            "label": "Entrance attire colour 2",
            "group": "Entrance",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          }
        }
      },
      {
        "costume": 4,
        "rosterIndex": 7,
        "female": false,
        "costumeSet": 1,
        "portrait": {
          "file": 17844,
          "width": 64,
          "height": 64
        },
        "palette": [
          "#000000",
          "#313131",
          "#dedede",
          "#ad1818",
          "#314ab5",
          "#087b31",
          "#e79400",
          "#de4a21",
          "#7b2184",
          "#bd21bd",
          "#c68c08",
          "#4a4a4a",
          "#d6d6e7",
          "#ce5a5a",
          "#6b8cd6",
          "#299c63",
          "#e7b552",
          "#de6b42",
          "#a563b5",
          "#bd5a9c",
          "#c6ad29",
          "#313931",
          "#e7e7d6",
          "#631008",
          "#31295a",
          "#084229",
          "#733108",
          "#7b1810",
          "#522152",
          "#6b184a",
          "#a58c08",
          "#bdbdd6"
        ],
        "fields": {
          "body_type": {
            "label": "Build",
            "group": "Body",
            "value": 10,
            "display": "STEVE AUSTIN",
            "range": [
              0,
              12
            ]
          },
          "head_shape": {
            "label": "Head shape",
            "group": "Head",
            "value": 6,
            "display": "Style 6",
            "range": [
              0,
              6
            ]
          },
          "face_number": {
            "label": "Face",
            "group": "Head",
            "value": 1,
            "display": "Style 1",
            "range": [
              0,
              126
            ]
          },
          "skin_color": {
            "label": "Skin colour",
            "group": "Head",
            "value": 0,
            "display": "Style 0",
            "range": [
              0,
              7
            ]
          },
          "hair_type": {
            "label": "Hair style",
            "group": "Head",
            "value": 0,
            "display": "Style 0",
            "range": [
              0,
              21
            ]
          },
          "hair_color": {
            "label": "Hair colour",
            "group": "Head",
            "value": 0,
            "display": "Style 0",
            "range": [
              0,
              7
            ]
          },
          "front_hair": {
            "label": "Front hair",
            "group": "Head",
            "value": 0,
            "display": "Style 0",
            "range": [
              0,
              63
            ]
          },
          "facial_hair": {
            "label": "Facial hair",
            "group": "Head",
            "value": 1,
            "display": "Style 1",
            "range": [
              0,
              31
            ]
          },
          "masks_etc": {
            "label": "Mask",
            "group": "Head",
            "value": 0,
            "display": "None",
            "range": [
              0,
              31
            ]
          },
          "hats_caps": {
            "label": "Hat",
            "group": "Head",
            "value": 0,
            "display": "None",
            "range": [
              0,
              9
            ]
          },
          "hats_caps_color": {
            "label": "Hat colour",
            "group": "Head",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "ring_attire": {
            "label": "Ring attire",
            "group": "Attire",
            "value": 64,
            "display": "Style 64",
            "range": [
              0,
              127
            ]
          },
          "ring_attire_color_1": {
            "label": "Ring attire colour 1",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "ring_attire_color_2": {
            "label": "Ring attire colour 2",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "upper_attire": {
            "label": "Upper attire",
            "group": "Attire",
            "value": 69,
            "display": "Style 69",
            "range": [
              0,
              124
            ]
          },
          "upper_attire_color_1": {
            "label": "Upper attire colour 1",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "upper_attire_color_2": {
            "label": "Upper attire colour 2",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "tattoo": {
            "label": "Tattoo",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              29
            ]
          },
          "gloves": {
            "label": "Gloves",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              7
            ]
          },
          "gloves_color": {
            "label": "Gloves colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "wristband": {
            "label": "Wristbands",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              7
            ]
          },
          "wristband_color": {
            "label": "Wristbands colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "left_elbow_pad": {
            "label": "Left elbow pad",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              7
            ]
          },
          "left_elbow_pad_color": {
            "label": "Left elbow pad colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "right_elbow_pad": {
            "label": "Right elbow pad",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              7
            ]
          },
          "right_elbow_pad_color": {
            "label": "Right elbow pad colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "left_knee_pad": {
            "label": "Left knee pad",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              15
            ]
          },
          "left_knee_pad_color": {
            "label": "Left knee pad colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "right_knee_pad": {
            "label": "Right knee pad",
            "group": "Attire",
            "value": 0,
            "display": "None",
            "range": [
              0,
              15
            ]
          },
          "right_knee_pad_color": {
            "label": "Right knee pad colour",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "boots": {
            "label": "Boots",
            "group": "Attire",
            "value": 1,
            "display": "Style 1",
            "range": [
              0,
              63
            ]
          },
          "boots_color_1": {
            "label": "Boots colour 1",
            "group": "Attire",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "boots_color_2": {
            "label": "Boots colour 2",
            "group": "Attire",
            "value": 1,
            "display": "Colour 1",
            "range": [
              0,
              31
            ],
            "colour": "#313131"
          },
          "entrance_attire": {
            "label": "Entrance attire",
            "group": "Entrance",
            "value": 0,
            "display": "None",
            "range": [
              0,
              31
            ]
          },
          "entrance_attire_color_1": {
            "label": "Entrance attire colour 1",
            "group": "Entrance",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          },
          "entrance_attire_color_2": {
            "label": "Entrance attire colour 2",
            "group": "Entrance",
            "value": 0,
            "display": "Default",
            "range": [
              0,
              31
            ],
            "colour": null
          }
        }
      }
    ]
  },
  "source": {
    "game": "WWF No Mercy (NTSC-U v1.1)",
    "extractedWith": "AKI Anvil",
    "raw": {
      "wrestler_id4": 2,
      "wrestler_id2": 2,
      "theme_song": 36,
      "entrance_video": 4,
      "height": 14,
      "unknown_07": 0,
      "weight": 152,
      "moveset_file_index": 508,
      "params_file_index": 507,
      "appearance_index": 4,
      "profile_index": 6,
      "padding": 0
    }
  }
}`}),Ce=`assets/characters/models`,O=`data/reference/no-mercy/_all-wrestlers.json`,we=Object.freeze([{id:`aki-man`,model:`aki_man`,authoredProfile:`data/characters/aki_man.json`,movesetDonor:`steve-austin`},{id:`al-snow`,model:`al_snow`},{id:`albert`,model:`albert`},{id:`andre-the-giant`,model:`andre_the_giant`},{id:`big-boss-man`,model:`big_boss_man`},{id:`bradshaw`,model:`bradshaw`},{id:`british-bulldog`,model:`british_bulldog`},{id:`buh-buh-ray-dudley`,model:`buh_buh_ray_dudley`},{id:`bull-buchanan`,model:`bull_buchanan`},{id:`cactus-jack`,model:`cactus_jack`},{id:`chris-benoit`,model:`chris_benoit`},{id:`chris-jericho`,model:`chris_jericho`},{id:`christian`,model:`christian`},{id:`chyna`,model:`chyna`},{id:`crash`,model:`crash`},{id:`d-lo-brown`,model:`d_lo_brown`},{id:`d-von-dudley`,model:`d_von_dudley`},{id:`dean-malenko`,model:`dean_malenko`},{id:`eddie-guerrero`,model:`eddie_guerrero`},{id:`edge`,model:`edge`},{id:`essa-rios`,model:`essa_rios`},{id:`faarooq`,model:`faarooq`},{id:`steve-austin`,model:`steve_austin`,authoredProfile:`data/characters/steve_austin.json`}].map(e=>Object.freeze(e))),k=Object.freeze([Object.freeze({position:Object.freeze({x:-110,y:90,z:0}),yaw:90}),Object.freeze({position:Object.freeze({x:110,y:90,z:0}),yaw:-90})]),Te={resolveAsset:t,readProfile:e=>Se[`../../../${e}`],profiles:ne,referenceRows:ie,catalogRows:oe.wrestlers};function A(e,t,n){let r=e.filter(t);if(r.length===0)throw Error(`${n} is missing`);if(r.length>1)throw Error(`${n} is ambiguous (${r.length} rows)`);return r[0]}function Ee(e,t,n,r){let i=r(e);if(i===void 0)throw Error(`${e}: required profile is missing`);if(!i.trim())throw Error(`${e}: required profile is empty`);let a;try{a=JSON.parse(i)}catch(t){throw Error(`${e}: invalid JSON (${t instanceof Error?t.message:String(t)})`,{cause:t})}let o=te(a,e);if(o.id!==t)throw Error(`${e}: expected character ID ${t}`);let{costumes:s}=a;if(s!==void 0){let t=Array.isArray(s)?s.find(e=>e?.costume===1):void 0;if(!t||t.glb!==n||t.posable!==!0)throw Error(`${e}: invalid costume 1 for ${n}`)}return o}function De(e=we,t=Te){if(!e.length)throw Error(`Singles roster inventory is empty`);let n=new Map,r=new Set;for(let i of e){let{id:e,model:a}=i;if(typeof e!=`string`||!e.trim())throw Error(`Singles roster entry needs an ID`);if(n.has(e))throw Error(`Singles roster ID ${e} is ambiguous (listed twice)`);if(typeof a!=`string`||!a.trim())throw Error(`Singles roster ${e}: model is missing`);if(r.has(a))throw Error(`Singles roster model ${a} is ambiguous (listed twice)`);r.add(a);let o=`${Ce}/${a}.glb`;if(!t.resolveAsset(o))throw Error(`${o}: required character model is not bundled`);let s=i.authoredProfile,c=s?Ee(s,e,o,t.readProfile):A(t.profiles,t=>t.id===e,`${O}: profile ${e}`),l=s?c.shortName:A(t.referenceRows,t=>t.id===e,`${O}: roster row ${e}`).profile.shortName;if(typeof l!=`string`||!l.trim())throw Error(`Singles roster ${e}: short name is missing`);let u=i.movesetDonor??e,{moveset:d}=A(t.catalogRows,e=>e.profile.id===u,`${O}: resolved moveset ${u}`),f=c.parameters[0];if(f!==1&&f!==2&&f!==3)throw Error(`Singles roster ${e}: invalid body speed ${f}`);n.set(e,Object.freeze({id:e,displayName:c.displayName??c.name,shortName:l,modelPath:o,weightLb:c.weightLb,weightClass:c.weightClass,speed:f,profileSource:s?`authored`:`reference`,profile:c,profilePath:s??O,moveset:d,movesetSource:u}))}return n}var j=De(),M=Object.freeze([...j.values()].map(e=>Object.freeze({id:e.id,displayName:e.displayName,shortName:e.shortName,modelPath:e.modelPath,weightLb:e.weightLb,weightClass:e.weightClass,speed:e.speed,profileSource:e.profileSource}))),Oe=new Map(M.map(e=>[e.id,e]));function ke(e){return typeof e==`string`&&j.has(e)}function Ae(e){return Oe.get(e)??null}function je(e){let t=j.get(e);if(!t)throw Error(`Unknown singles wrestler "${e}"`);return t}function Me(e,t=0){let n=je(e),r=k[t];if(!Number.isInteger(t)||!r)throw RangeError(`Singles slot ${t} is not 0 or 1`);return Object.freeze({...n,index:t,setup:Object.freeze({position:Object.freeze({...r.position}),yaw:r.yaw,speed:n.speed,movementStyle:0})})}function N(e){let t=e.combatProfile.weightLb-100,n=t<131?1024:t<300?2048:4096;return Object.freeze({id:e.id,displayName:e.displayName,shortName:e.shortName,modelPath:g(e),weightLb:e.combatProfile.weightLb,weightClass:n,speed:e.combatProfile.speed,profileSource:`user`,wrestlerSource:`user`,cawRecord:e})}function Ne(e=[]){if(!e.length)return M;let t=[...e].sort((e,t)=>e.displayName.localeCompare(t.displayName,`en`)||e.id.localeCompare(t.id,`en`)).map(N);return Object.freeze([...M,...t])}function Pe(e,t=[]){let n=Ae(e);if(n)return n;let r=t.find(t=>t.id===e);return r?N(r):null}function P(e,t=0,n=[]){if(j.has(e))return Me(e,t);let r=n.find(t=>t.id===e);if(!r)throw Error(`Unknown singles wrestler "${e}"`);let i=k[t];if(!Number.isInteger(t)||!i)throw RangeError(`Singles slot ${t} is not 0 or 1`);let a=ae(r),o=re(r.moveset),s=N(r);return Object.freeze({...s,profile:a,profilePath:`save/wrestlers/${r.id}.json`,moveset:o,movesetSource:r.moveset.donorId,index:t,setup:Object.freeze({position:Object.freeze({...i.position}),yaw:i.yaw,speed:r.combatProfile.speed,movementStyle:a.movementStyle})})}var F=Object.freeze({pinfall:!0,submission:!0,countOut:Object.freeze({enabled:!0,limit:10}),ko:!1,timeLimitMinutes:null,ropeBreak:!0}),Fe=Object.freeze({preBellUpdates:0,winnerTaunt:!1});function I(e,t){if(typeof e!=`boolean`)throw TypeError(`${t} must be a boolean`);return e}function L(e){if(!e||typeof e!=`object`)throw TypeError(`Match rules are required`);let t=e.countOut;if(!t||typeof t!=`object`)throw TypeError(`countOut rule is required`);if(t.limit!==10&&t.limit!==20)throw RangeError(`Count-out limit must be 10 or 20`);let n=e.timeLimitMinutes;if(n!==null&&(!Number.isInteger(n)||n<1||n>99))throw RangeError(`Time limit must be null or an integer number of minutes from 1 to 99`);return Object.freeze({pinfall:I(e.pinfall,`pinfall`),submission:I(e.submission,`submission`),countOut:Object.freeze({enabled:I(t.enabled,`countOut.enabled`),limit:t.limit}),ko:I(e.ko,`ko`),timeLimitMinutes:n,ropeBreak:I(e.ropeBreak,`ropeBreak`)})}function R(e){if(!e||typeof e!=`object`)throw TypeError(`Match start options are required`);let t=e.preBellUpdates;if(!Number.isInteger(t)||t<0||t>90)throw RangeError(`preBellUpdates must be an integer from 0 to 90`);return Object.freeze({preBellUpdates:t,winnerTaunt:I(e.winnerTaunt,`winnerTaunt`)})}function Ie(e){return e.timeLimitMinutes===null?null:e.timeLimitMinutes*60*30}function Le(e){let t=Math.floor(Math.max(0,e)/30);return`${String(Math.floor(t/60)).padStart(2,`0`)}:${String(t%60).padStart(2,`0`)}`}function Re(e){return!Number.isFinite(e)||e<1?{count:0,phase:`idle`}:e<=12?{count:0,phase:`approach`}:e>=90?{count:3,phase:`decisive`}:{count:Math.floor(e/30),phase:`counting`}}var ze=Object.freeze({count:0,phase:`idle`,ticksInCount:0,targetIndex:null,actorIndex:null,sequence:0});function Be(e){return Object.freeze({enabled:!1,limit:e,sequenceTicks:0,count:0,outside:Object.freeze([!1,!1]),outsideTicks:Object.freeze([0,0])})}var Ve=`Enable a finish rule or set a time limit.`,z=Object.freeze({preBellUpdates:30,winnerTaunt:!0}),He=Object.freeze([{name:`Tag Match`,format:`2 vs. 2`},{name:`Triple Threat Match`,format:`1 vs. 1 vs. 1`},{name:`Handicap Match`,format:`2 vs. 1`},{name:`Cage Match`,format:`1 vs. 1`}].map(e=>Object.freeze(e))),B=Object.freeze([{value:`10`,label:`10`,rule:Object.freeze({enabled:!0,limit:10})},{value:`20`,label:`20`,rule:Object.freeze({enabled:!0,limit:20})},{value:`off`,label:`Off`,rule:Object.freeze({enabled:!1,limit:10})}]),V=Object.freeze([{value:`unlimited`,label:`Unlimited`,minutes:null},{value:`5`,label:`5 min`,minutes:5},{value:`10`,label:`10 min`,minutes:10},{value:`15`,label:`15 min`,minutes:15},{value:`20`,label:`20 min`,minutes:20},{value:`30`,label:`30 min`,minutes:30}]),H=Object.freeze([{value:`30`,label:`30 ticks`,updates:30},{value:`0`,label:`Immediate`,updates:0}]),U=Object.freeze([{value:`easy`,label:`Easy`},{value:`normal`,label:`Normal`},{value:`hard`,label:`Hard`}]),Ue=new Set([`arena_missing`,`arena_hidden`,`arena_unsupported`,`arena_other_save`,`arena_deleted`,`arena_image_missing`]);function We(e){return{origin:e,participants:[{wrestlerId:`steve-austin`,control:`human`,difficulty:`normal`},{wrestlerId:`aki-man`,control:`cpu`,difficulty:`normal`}],arena:{kind:`bundled`,arenaId:`raw`},rules:W(F),start:{...z}}}function W(e){return{...e,countOut:{...e.countOut}}}function Ge(e){return{origin:e.origin,participants:[{...e.participants[0]},{...e.participants[1]}],arena:{...e.arena},rules:W(e.rules),start:{...e.start}}}function G(e){return e.kind===`bundled`?`bundled:${e.arenaId}`:`custom:${e.saveId}:${e.arenaId}`}function Ke(e){let t=/^bundled:([^:]+)$/.exec(e);if(t)return{kind:`bundled`,arenaId:t[1]};let n=/^custom:([^:]+):([^:]+)$/.exec(e);return n?{kind:`custom`,saveId:n[1],arenaId:n[2]}:null}function qe(e){return e.enabled?e.limit===20?`20`:`10`:`off`}function Je(e){let t=B.find(t=>t.value===e);if(!t)throw RangeError(`Unknown count-out choice "${e}"`);return{...t.rule}}function K(e){return V.find(t=>t.minutes===e)?.value??null}function Ye(e){let t=V.find(t=>t.value===e);if(!t)throw RangeError(`Unknown time limit choice "${e}"`);return t.minutes}function q(e){return H.find(t=>t.updates===e)?.value??null}function Xe(e){let t=H.find(t=>t.value===e);if(!t)throw RangeError(`Unknown pre-bell choice "${e}"`);return t.updates}function Ze(e){return e.pinfall||e.submission||e.ko||e.countOut.enabled||e.timeLimitMinutes!==null}function Qe(e,t,n){e.participants[t].control=n,t===1&&n===`human`&&(e.participants[0].control=`human`)}function $e(e){return Ue.has(e.code)}function et(e){return e.state===`unassigned`?`Unassigned`:`${e.state===`connected`?`Connected`:`Disconnected`} · ${e.label}`}function J(e){return e.activeSave===void 0?i.workspace.value?i.activeSave:null:e.activeSave}function Y(e){return{ids:e.bundledArenaIds??s,byId:e.bundledArenaById??a,resolve:e.resolveAsset??t}}function X(e,t){let r=new Set(t?.images.map(e=>e.id)??[]);return[...n(e)].filter(e=>!r.has(e))}function tt(e,t){let n=c(e);if(!n)return null;let{ids:r,byId:i}=Y(t);for(let t of r()){let r=i(t);if(r?.stage===e&&r.displayName===n.displayName&&r.previewImage)return r.previewImage}return null}function nt(e,t,n){return D(e)||(n&&X(e,t).length?`An imported image this arena uses is missing from the save.`:null)}function Z(e,t,n,r){let{resolve:i}=Y(r),a=e.stage?c(e.stage):null,o=e.previewImage||(e.stage?tt(e.stage,r):null),s=nt(e,n,t.kind===`custom`);return Object.freeze({key:Object.freeze({...t}),keyString:G(t),arenaId:e.id,displayName:e.displayName??e.id,isCustom:t.kind===`custom`,stageId:e.stage??null,stageName:a?.displayName??null,previewUrl:o?i(o):null,supported:s===null,unsupportedReason:s})}function rt(e={}){let t=J(e),{ids:n,byId:r}=Y(e),i=n().map(e=>r(e)).filter(e=>!!e&&e.hidden!==!0).map(n=>Z(n,{kind:`bundled`,arenaId:n.id},t,e)),a=t?t.arenas.filter(e=>e.hidden!==!0).map(n=>Z(n,{kind:`custom`,saveId:t.id,arenaId:n.id},t,e)):[];return Object.freeze([...i,...a].sort((e,t)=>e.displayName.localeCompare(t.displayName)||Number(e.isCustom)-Number(t.isCustom)))}function Q(e){if(e&&typeof e==`object`&&!Object.isFrozen(e)){Object.freeze(e);for(let t of Object.values(e))Q(t)}return e}function it(e){return[e.arenaTextures,e.ringTextures].flatMap(e=>Object.values(e??{})).filter(e=>typeof e==`string`)}function $(e,t,n){return Object.freeze({code:e,field:t,message:n})}function at(e,t){let n=null,r=null;try{n=L(e.rules),Ze(n)?K(n.timeLimitMinutes)||(t.push($(`invalid_rules`,`rules`,`Choose a listed time limit.`)),n=null):(t.push($(`no_finish`,`rules`,Ve)),n=null)}catch{t.push($(`invalid_rules`,`rules`,`These match rules are not valid. Choose the rules again.`))}try{r=R(e.start),q(r.preBellUpdates)||(t.push($(`invalid_start`,`start`,`Choose a listed Pre-Bell Intro.`)),r=null)}catch{t.push($(`invalid_start`,`start`,`These start options are not valid. Choose them again.`))}return{rules:n,start:r}}function ot(e,t,n){let[r,i]=e.participants,a=!0;if(r.control===`cpu`&&i.control!==`cpu`&&(n.push($(`p1_cpu_requires_cpu_p2`,`p1`,`P1 can be CPU only for a CPU vs. CPU watch match. Set P2 Controller to CPU or P1 Controller to P1 Human.`)),a=!1),t&&r.control===`human`){let e=t.slots[0];e.state===`disconnected`?(n.push($(`p1_device_disconnected`,`p1`,`P1's controller is disconnected. Rejoin it or choose Keyboard & Mouse in P1 Device.`)),a=!1):e.state!==`connected`&&(n.push($(`p1_device_unassigned`,`p1`,`Assign a P1 device in P1 Device.`)),a=!1)}if(t&&i.control===`human`){let e=t.slots[1];e.state===`disconnected`?(n.push($(`p2_device_disconnected`,`p2`,`P2's gamepad is disconnected. Reconnect it in P2 Device or set P2 Controller to CPU.`)),a=!1):e.state!==`connected`&&(n.push($(`p2_device_unassigned`,`p2`,`Assign a connected gamepad in P2 Device to use Controller 2.`)),a=!1)}for(let t of e.participants)t.control===`cpu`&&!U.some(e=>e.value===t.difficulty)&&(a=!1),t.control!==`cpu`&&t.control!==`human`&&(a=!1);if(!a)return null;let o=t=>e.participants[t].control===`human`?Object.freeze({kind:`human`,slot:t}):Object.freeze({kind:`cpu`,difficulty:e.participants[t].difficulty});return Object.freeze([o(0),o(1)])}function st(e,t,n,r){let i=e.arena,a=e=>{let t=D(e);return t?(r.push($(`arena_unsupported`,`arena`,`${e.displayName??e.id} is not available for Singles. ${t} Choose another arena.`)),!0):!1};if(i?.kind===`bundled`){let e=Y(n).byId(i.arenaId);return e?e.hidden===!0?(r.push($(`arena_hidden`,`arena`,`The selected arena is not available in Singles. Choose another arena.`)),null):a(e)?null:e:(r.push($(`arena_missing`,`arena`,`The selected arena is no longer available. Choose another arena.`)),null)}if(i?.kind===`custom`){if(!t||t.id!==i.saveId)return r.push($(`arena_other_save`,`arena`,`The selected custom arena belongs to a different save. Choose an arena from the current save.`)),null;let e=t.arenas.find(e=>e.id===i.arenaId);return e?e.hidden===!0?(r.push($(`arena_hidden`,`arena`,`The selected arena is not available in Singles. Choose another arena.`)),null):a(e)?null:X(e,t).length?(r.push($(`arena_image_missing`,`arena`,`${e.displayName} uses an imported image that is missing from this save. Choose another arena.`)),null):e:(r.push($(`arena_deleted`,`arena`,`The selected custom arena was deleted. Choose another arena.`)),null)}return r.push($(`arena_missing`,`arena`,`Choose an arena.`)),null}function ct(e,t={}){let n=[],r=J(t),{rules:i,start:a}=at(e,n),o=r?.wrestlers??[],s=e.participants.map((e,t)=>{let r=e.wrestlerId;if(ke(r))return P(r,t,o);if(typeof r==`string`&&o.some(e=>e.id===r))try{return P(r,t,o)}catch{return n.push($(`wrestler_unavailable`,t===0?`p1`:`p2`,`The selected custom wrestler for P${t+1} is no longer valid. Choose another wrestler.`)),null}return typeof r==`string`&&r.startsWith(`caw_`)?(n.push($(`wrestler_unavailable`,t===0?`p1`:`p2`,`The selected custom wrestler for P${t+1} is not in the current save. Choose another wrestler.`)),null):(n.push($(`unknown_wrestler`,t===0?`p1`:`p2`,`Choose a wrestler for P${t+1}.`)),null)}),c=ot(e,t.devices??null,n),l=st(e,r,t,n);if(n.length||!i||!a||!c||!l||!s[0]||!s[1])return Object.freeze({ok:!1,launch:null,errors:Object.freeze(n)});let u=Q(structuredClone(l)),d=e.arena.kind===`custom`,f=Object.freeze({origin:e.origin,originSaveId:r?.id??null,arena:u,arenaKey:G(e.arena),arenaId:u.id,arenaDisplayName:u.displayName??u.id,arenaPath:d?`custom/${r.id}/${u.id}`:`data/environments/arenas/${u.id}.json`,isCustomArena:d,stageId:u.stage,textureValues:Object.freeze(it(u)),participants:Object.freeze([s[0],s[1]]),writers:c,rules:i,start:a});return Object.freeze({ok:!0,launch:f,errors:Object.freeze([])})}export{Pe as A,F as C,Ie as D,Re as E,be as M,xe as N,L as O,se as P,ze as S,Be as T,ct as _,V as a,Ye as b,qe as c,et as d,$e as f,Xe as g,q as h,H as i,Ne as j,R as k,Je as l,Ke as m,U as n,G as o,rt as p,He as r,Ge as s,B as t,We as u,Qe as v,Le as w,Fe as x,K as y};