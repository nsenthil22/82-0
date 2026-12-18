// Small pitch contours and emphasis preserve each neural speaker's identity.
// Values are relative to the model's own, already expressive pronunciation.
export const SPEECH_DELIVERY={
  normal:{pace:1,gap:110,gain:.93,presence:1.5,pitch:[0,18,8,-16]},
  analysis:{pace:.97,gap:100,gain:.88,presence:1,pitch:[-8,12,4,-22]},
  build:{pace:1.025,gap:75,gain:.98,presence:2,pitch:[-8,22,44,24]},
  shot:{pace:1.06,gap:65,gain:1.02,presence:2.5,pitch:[4,38,72,36]},
  highlight:{pace:1.075,gap:95,gain:1.09,presence:3,pitch:[26,96,65,-8]},
  clutch:{pace:1.08,gap:100,gain:1.12,presence:3.5,pitch:[30,112,82,8]},
  disappointment:{pace:.95,gap:110,gain:.90,presence:1.2,pitch:[18,2,-12,-38]},
  celebration:{pace:1.025,gap:130,gain:1.07,presence:2.5,pitch:[20,75,48,-18]},
};
export function speechDelivery(energy='normal'){return SPEECH_DELIVERY[energy]??SPEECH_DELIVERY.normal;}

// The preview uses the same delivery changes as the corresponding live calls.
export const BROADCAST_DEMO=[
  {text:'Tie game. This is where every possession matters.',energy:'analysis'},
  {text:'Curry comes off the screen... a little room!',energy:'build'},
  {text:'For three!',energy:'shot'},
  {text:'Oh, he got it! What a shot! Curry gives them the lead!',energy:'clutch'},
];
