import{r as e}from"./rolldown-runtime-C0FnF6B9.js";import{n as t,t as n}from"./researchCsv-Ch7Ie6dQ.js";var r=`category,item,condition,value_units,unit,value_metric,game_value_or_angle_units,address,tag,roster_value,notes\r
walk,walk toward opponent,level 0,4.5,units/update,1.35 m/s,,0x8014DBB0,Confirmed,,per axis; diagonal x0.7071 per axis\r
walk,walk away from opponent,level 0,3.4,units/update,1.02 m/s,,0x8014DBB0,Confirmed,,\r
run,run speed,level 0,9.0,units/update,2.7 m/s,,0x80131C40 flag 8,Confirmed,,constant; no acceleration\r
walk,walk toward opponent,level 1,5.25,units/update,1.575 m/s,,0x8014DBB0,Confirmed,,per axis; diagonal x0.7071 per axis\r
walk,walk away from opponent,level 1,3.7,units/update,1.11 m/s,,0x8014DBB0,Confirmed,,\r
run,run speed,level 1,10.5,units/update,3.15 m/s,,0x80131C40 flag 8,Confirmed,,constant; no acceleration\r
walk,walk toward opponent,level 2,6.0,units/update,1.8 m/s,,0x8014DBB0,Confirmed,,per axis; diagonal x0.7071 per axis\r
walk,walk away from opponent,level 2,4.0,units/update,1.2 m/s,,0x8014DBB0,Confirmed,,\r
run,run speed,level 2,12.0,units/update,3.6 m/s,,0x80131C40 flag 8,Confirmed,,constant; no acceleration\r
walk,walk toward opponent,level 3,6.75,units/update,2.025 m/s,,0x8014DBB0,Confirmed,,per axis; diagonal x0.7071 per axis\r
walk,walk away from opponent,level 3,4.3,units/update,1.29 m/s,,0x8014DBB0,Confirmed,,\r
run,run speed,level 3,13.5,units/update,4.05 m/s,,0x80131C40 flag 8,Confirmed,,constant; no acceleration\r
walk,speed level,"speed param 1: leg>=10 -> 1, else 0",,,,,0x80131C40,Confirmed,params field 0 (not re-read),leg joint +0x2D0; Special! counts as 50\r
walk,speed level,"speed param 2: leg>=30 -> 2, >=10 -> 1, else 0",,,,,0x80131C40,Confirmed,,\r
walk,speed level,"speed param 3: leg>=30 -> 3, >=10 -> 2, else 1",,,,,0x80131C40,Confirmed,,\r
walk,diagonal scale,D-pad diagonal,0.7071,factor per axis,,,0x80151240,Confirmed,,\r
walk,slow flag,flag 4,0.125,factor,,,0x80131E08,Confirmed,,caller not identified\r
walk,apron walk,on the apron,3.0,units/update,0.9 m/s,,0x80131C40,Confirmed,,\r
run,apron run,on the apron,12.0,units/update,3.6 m/s,,0x80131C40,Confirmed,,\r
walk,slow walk,speed flag 0x10 / 0x20 (127 back-hold Run option uses 0x20),1.5,units/update,0.45 m/s,,0x8011A2E4,Confirmed,,\r
walk,flag 0x40 speed,speed flag 0x40,8.0,units/update,2.4 m/s,,0x80131C40,Confirmed,,caller not identified\r
walk,dazed push,walking into a state-50 opponent,0.5,factor (both move),,"angle < 23 (2.0 deg), facing < 257 (22.6 deg)",0x80131E08,Confirmed,,\r
facing,auto-face in state 1,not on the apron,30,deg/update,900 deg/s,341,0x800EBA84,Confirmed,,\r
facing,guard auto-face,state 76,30,deg/update,,341,0x800E8A70,Confirmed,,\r
strike,strike wind-up turn,state 34/35 before t3/2,1.93,deg/update,,22,0x80123288,Confirmed,,then 11 units (0.97 deg) until t3\r
run,rope rebound angle window,run direction vs rope normal,88,deg,,dot < -0.0349,0x80110D7C,Confirmed,,outside it the runner slides along\r
run,rebound in,anim 11953,5,updates,0.17 s,,0x8010F624,Data,,\r
run,rebound out,anim 11954,13,updates,0.43 s,,0x8010F624,Data,,leaves perpendicular to the rope\r
run,rebound limit,player run,-1,rebounds left,unlimited,+0xBC = -1,0x800E6214,Confirmed,,held at -1\r
run,rebound limit,state 165 run,3,rebounds,,+0xBC = 3,0x8010FF60,Confirmed,,then run stop (state 3 step 3)\r
run,whip counter window,"first rope, start of rebound",3,updates,0.1 s,,0x8010F624,Confirmed,,"A/B/L/R, type 3 roll"\r
run,turn round at the ropes,start of run against the ropes,6,updates,,diff/6 per update,0x8010F624 step 5,Confirmed,,\r
run,runner collision distance,both running,120,units,1.20 m,yaw diff >= 683 (60 deg),0x80150838,Confirmed,,\r
run,ring post radius,whipped runner,55,units,0.55 m,,0x80110D7C,Confirmed,,-> state 22\r
run,over-the-top window,run bits 0x80/0x100,20,updates,0.67 s,,0x80110D7C,Confirmed,,\r
run,roll-under lookahead,running,50,units,0.50 m,,0x80110A90,Confirmed,,\r
run,"roll-under angle, C-Up",head-on,2,deg,,dot < -0.99939,0x80110A90,Confirmed,,\r
run,"roll-under angle, Run held",opponent outside,50,deg,,dot < -0.6428,0x80110A90,Confirmed,,\r
dive,running dive range,"265/266 without record flag 0x20, and 267",180,units,1.80 m,"window [R-12, R]",0x80110520,Confirmed,,\r
dive,running dive range,265/266 with record flag 0x20,390,units,3.90 m,"window [R-12, R]",0x80110520,Confirmed,,\r
dive,flight time,dives,t12 - t11 + 1,updates,,Toki1 +0x2FA/+0x2FB,0x80138F54,Confirmed,,\r
dive,max reach,dives,2 x fly_target x T,units,,T = 0.70/0.85/1.00/1.15/1.30 by params byte 0x14,0x80138F54,Confirmed,,\r
dive,min reach,by state,60 / 100 / 120,units,0.6 / 1.0 / 1.2 m,,0x80138F54,Confirmed,,\r
dive,yaw clamp,"256/257, 261/262, 279 vs corner inward",40,deg,,455,0x80138F54,Confirmed,,\r
dive,yaw clamp,"263/264, 280 vs corner outward",110,deg,,1251,0x80138F54,Confirmed,,\r
dive,yaw clamp,"269, 278 vs side inward; 270 vs corner inward",20,deg,,227,0x80138F54,Confirmed,,\r
dive,yaw clamp,"273-275, 281 vs own facing",30,deg,,341,0x80138F54,Confirmed,,\r
dive,aim point,272,480.8,units from the corner,4.81 m,,0x80138F54,Confirmed,,\r
dive,approach turn,121-125,11.95,deg/update,,136,0x8013C164,Confirmed,,\r
turnbuckle,perch wait,A/B/Run held,150,updates,5.0 s,mask 0xC004,0x8013A9D4,Confirmed,,\r
turnbuckle,climb from ring,12084 / 12085 / 12086 / 12087,40 / 35 / 80 / 65,updates,1.3 / 1.2 / 2.7 / 2.2 s,,0x8013A9D4,Data,,pelvis rises 0.85-0.89 m\r
turnbuckle,climb down,12090 / 12089 / 12098 / 12097,29 / 40 / 42 / 42,updates,,,0x8013A9D4,Data,,\r
transit,roll out under the ropes,11852 / 13019,245 / 184,units forward,2.45 / 1.84 m,down 87 / 90,0x8011FDE8,Data,,30 / 29 updates\r
transit,roll in under the ropes,11853 / 13018,206 / 152,units forward,2.06 / 1.52 m,up 93 / 90,0x8011FDE8,Data,,35 / 25 updates\r
transit,over the top rope,12143 / 12144,206 / 197,units,2.06 / 1.97 m,,0x8011E2F0,Data,,"40 / 42 updates, ends lying"\r
transit,apron to floor,12128 / 13017,72 / 98,units,0.72 / 0.98 m,down 93 / 90,0x8011E748,Data,,26 / 31 updates\r
transit,floor to apron,13016,113,units,1.13 m,up 90,0x8011EBC0,Data,,31 updates\r
transit,step over / run up to downed,11979 / 11980,208 / 174,units,2.08 / 1.74 m,,,Data,,24 / 17 updates\r
transit,steps zone on the apron,toward c0 / c2,175,units past centre line,1.75 m,"x>175 (side 0) / z>175 (side 1), mirrored at c2",0x8013DA8C,Confirmed,,\r
collision,standing body radius,every wrestler,33,units,0.33 m,,0x800EBD2C,Confirmed,,\r
collision,prop body radius,props,60,units,0.60 m,,0x800EBD2C,Confirmed,,\r
collision,push-out divisor,"walk/run 4, strikes 2",4 / 2,,,,0x8012C00C,Confirmed,,\r
collision,push-out cap,total >= 15,7.5,units/update,0.075 m,,0x8012C474,Confirmed,,\r
collision,wall sphere,"centre at base y + 10, radius = joint bbox half-extent",min 30,units,0.30 m,,0x8012CB8C,Confirmed,,\r
collision,corner radius,mode 0 / 1 / 2 / 3,43.84 / 56.57 / 73.54 / 127.28,units,0.44 / 0.57 / 0.74 / 1.27 m,,0x8012BE50,Confirmed,,\r
strike,coarse strike range,pelvis to pelvis,460,units,4.60 m,,0x8012069C,Confirmed,,\r
strike,strike height band,above target lowest joint,180,units,1.80 m,,0x8016B778,Confirmed,,\r
guard,guard minimum,state 76,5,updates,0.17 s,,0x800E8A70,Confirmed,,\r
guard,guard release,after R up,6,updates,0.2 s,age 100 -> 106,0x800E8A70,Confirmed,,\r
guard,fresh-guard counter window,guard age < 3,3,updates,0.1 s,,0x80121330,Confirmed,,\r
guard,blocked strike,"state 77, 11870-11875",4,updates,,+1 spirit (engine record 3),0x800E8D28,Data,,\r
reaction,light reaction,"classes 0-3, 5, 6",18,updates,0.6 s,,0x80124AE4,Data,,ends standing\r
reaction,stagger,12541-12553,21 / 25,updates,,1.17-1.32 m travel,0x800E873C,Data,,ends doubled over\r
state21,ring steps / barricade crash,12005 / 12004 / 12003,11 / 25 / 49,updates,,stun type 4 = 180 - (spirit/2 + HP/4) on failure,0x800E6424,Confirmed,,\r
`,i=`feature,area_location_bit,list_or_table_address,x_min,x_max,z_min,z_max,y_min,y_max,metres_note,wall_type_+38,flags_+40,what_touching_it_allows,tag,notes\r
"ropes, side 0 (+z)",ring (1),0x80146BF0,-230,230,230,230,90,220,2.30 m from centre,0x802 (Up + rope),0x94,rebound when running; C-Up + Up -> 110 leave the ring; rope break; 114/115 dives,Confirmed,\r
"ropes, side 1 (+x)",ring (1),0x80146BF0,230,230,-230,230,90,220,2.30 m,0x102 (Right + rope),0x94,as side 0 with Right,Confirmed,\r
"ropes, side 2 (-z)",ring (1),0x80146BF0,-230,230,-230,-230,90,220,2.30 m,0x402 (Down + rope),0x94,as side 0 with Down,Confirmed,\r
"ropes, side 3 (-x)",ring (1),0x80146BF0,-230,-230,-230,230,90,220,2.30 m,0x202 (Left + rope),0x94,as side 0 with Left,Confirmed,\r
corner c0,ring,0x8014D1A8,230,230,230,230,90,90,"(2.30, 2.30) m",,,"in-corner radius 43.8 / 56.6 / 73.5 / 127.3 by mode; D-pad toward = UR, away = DL; yaw out 512, in -1536",Confirmed,turnbuckle; steps outside this corner\r
corner c1,ring,0x8014D1A8,230,230,-230,-230,90,90,,,,"toward = DR, away = UL; yaw out 1536, in -512",Confirmed,\r
corner c2,ring,0x8014D1A8,-230,-230,-230,-230,90,90,,,,"toward = DL, away = UR; yaw out -1536, in 512",Confirmed,steps outside this corner\r
corner c3,ring,0x8014D1A8,-230,-230,230,230,90,90,,,,"toward = UL, away = DR; yaw out -512, in 1536",Confirmed,\r
"apron box, side 0 (mirrored per side)",apron (2),0x8014D390[side],-208,208,235,295,90,220,"2.35-2.95 m out, 4.16 m long",apron (4),"outer edge 4, inner face 8, ends toward the steps corners 4, other ends 0",outer + outward D-pad + C-Up -> 110 (to floor); inner + toward ring + C-Up -> 111 (into ring); end near c0/c2 past 175 + D-pad toward steps + C-Up -> 110 with step bit 4/8,Confirmed,walk 3.0 / run 12.0 along it\r
"ring skirt, middle sections",floor (4),0x8014D290[side] (+16 x arena),-280,280,280,280,0,90,2.80 m (all four sides),skirt (0x10),0x1D9,C-Up + toward it -> 111 (onto apron); running + C-Up head-on -> 155 roll in; whipped runner -> 21,Confirmed,listed for side 0; same at x/z = +-280\r
"ring skirt, corner pieces",floor (4),0x8014D290[side],,,,,0,90,"near (+-280, +-280)",skirt (0x10),0x101,solid only (no climbing in at a corner); whipped runner -> 21,Confirmed,\r
ring posts,floor (4),run step 0x80110D7C,280,280,280,280,,,"(+-2.80, +-2.80) m",,,whipped runner within 55 (0.55 m) -> 22 (hits the post),Confirmed,"four posts at (+-280, +-280)"\r
steps at c0,floor (4),0x8014D290[side],219,378,219,378,,,"quad (219,280)-(315,378)-(378,315)-(280,219); 2.19-3.78 m",steps,0x21; step face 0x28 (walls 47 / 52),face + C-Up -> 110 with bit 4/8 (up the steps); whipped runner -> 21,Confirmed,\r
steps at c2,floor (4),0x8014D290[side],-378,-219,-378,-219,,,mirror of c0,steps,0x21; face 0x28,as c0,Confirmed,\r
"barricade, sides",floor (4),0x8014D290[side],-530,530,-615,455,0,100,x = +-5.30 m,barricade (8),0x1121,solid; whipped runner -> 21,Confirmed,walls at x = +-530 between z -615 and +455\r
"barricade, entrance side",floor (4),0x8014D290[side],-455,455,530,530,0,100,"z = +5.30 m, gap |x| < 1.40 m",barricade (8),0x1121,solid,Confirmed,|x| 140-455; chamfers 455-530 to the side walls\r
entrance aisle,floor (4),0x8014D290[side],-140,140,530,800,0,100,walls x = +-1.40 m; end z = 8.00 m,barricade (8),sides 0x1121; end 0x200,solid,Confirmed,\r
"barricade, far side",floor (4),0x8014D290[side],-455,455,-690,-690,0,100,z = -6.90 m,barricade (8),0x1121,solid,Confirmed,|x| 113-455; chamfers -615 to -690\r
announce-table box,0x40,0x80147E20 (inside); faces in 0x8014D290,-113,113,-690,-530,0,100,front face z = -5.30 m,barricade (8),0x1D9 (walls 25-27),C-Up + toward it -> 111 with bit 1 (onto the table); whipped runner -> 21,Confirmed (table identity Inferred),\r
other boxes,0x80 / 0x100 / 0x400,0x8014BC8C / 0x8014B704 / 0x8014D3A0[side],,,,,,,,,,not dumped,Unverified,\r
fallback list,other,0x8014C500,,,,,,,,,,not dumped,Unverified,\r
"side yaw table, outward",,0x8014D1D8,,,,,,,"[0, 1024, 2048, -1024]",,,rebound in (faces the ropes),Confirmed,\r
"side yaw table, inward",,0x8014D1E8,,,,,,,opposite of outward,,,rebound out (perpendicular),Confirmed,\r
corner yaw tables,,0x8014D1F8 / 0x8014D208,,,,,,,"out [512,1536,-1536,-512]; in [-1536,-512,512,1536]",,,"perch facing, dive clamps",Confirmed,\r
apron D-pad tables,,0x8014D218 / 0x8014D220,,,,,,,"out [Up,Right,Down,Left]; in [Down,Left,Up,Right] by side",,,apron transit direction,Confirmed,\r
corner D-pad tables,,0x8014D228 / 0x8014D230,,,,,,,"out [UR,DR,DL,UL]; in [DL,UL,UR,DR] by corner",,,corner actions,Confirmed,"halfwords 0x900,0x500,0x600,0xA00 / 0x600,0xA00,0x900,0x500"\r
surfaces,,0x80130038,,,,,0,90,floor 0 m; ring and apron 0.90 m,,,base y reset to the surface on every location change,Confirmed,\r
`,a=e({movementData:()=>c,ringGeometry:()=>d}),o=t(r);function s(e,t,r){let i=o.filter(n=>n.category===e&&n.item===t&&(r===void 0||n.condition===r));if(i.length!==1)throw Error(`Expected one movement row for ${e}/${t}/${r??`*`}`);return n(i[0],`value_units`)}var c=Object.freeze({toward:Object.freeze([0,1,2,3].map(e=>s(`walk`,`walk toward opponent`,`level ${e}`))),away:Object.freeze([0,1,2,3].map(e=>s(`walk`,`walk away from opponent`,`level ${e}`))),run:Object.freeze([0,1,2,3].map(e=>s(`run`,`run speed`,`level ${e}`))),turnLimit:s(`facing`,`auto-face in state 1`),reboundIn:s(`run`,`rebound in`),reboundOut:s(`run`,`rebound out`),reboundAngle:s(`run`,`rope rebound angle window`),ropeStartTurn:s(`run`,`turn round at the ropes`),runnerCollisionDistance:s(`run`,`runner collision distance`),cornerRadii:Object.freeze([43.8,56.6,73.5,127.3])}),l=t(i),u=[{x:0,z:-1},{x:-1,z:0},{x:0,z:1},{x:1,z:0}].map((e,t)=>{let r=l.find(e=>e.feature.startsWith(`ropes, side ${t} `));if(!r)throw Error(`Missing rope geometry for side ${t}`);let i=/^0x[\da-f]+/i.exec(r[`wall_type_+38`]);if(!i)throw Error(`Missing rope type for side ${t}`);return Object.freeze({id:t,side:t,location:1,a:Object.freeze({x:n(r,`x_min`),z:n(r,`z_min`)}),b:Object.freeze({x:n(r,`x_max`),z:n(r,`z_max`)}),normal:Object.freeze(e),yMin:n(r,`y_min`),yMax:n(r,`y_max`),type:Number(i[0]),flags:n(r,`flags_+40`)})}),d=Object.freeze({matHeight:90,corners:Object.freeze([0,1,2,3].map(e=>{let t=l.find(t=>t.feature===`corner c${e}`);if(!t)throw Error(`Missing corner c${e}`);return Object.freeze({x:n(t,`x_min`),y:n(t,`y_min`),z:n(t,`z_min`)})})),walls:Object.freeze(u)});export{a as n,d as r,c as t};