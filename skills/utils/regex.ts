export interface IRegExp {
  [key: string]: RegExp;
}

export const regex = {
  allDots: new RegExp(/\./g),
  allHyphen: new RegExp(/\-/g),
  DNIWithoutDots: new RegExp(/^\d[0-9]{6,7}-[0-9Kk]{1}$/im),
  continuousSpaces: new RegExp(/\s{1,}/g),
  ISODateFormat: new RegExp(/^(\d{4})\-(\d{2})\-(\d{2})$/m),
  ISODateTimeFormat: new RegExp(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{2,3})?[Zz]?$/i),
  email: new RegExp(/^([a-zA-Z0-9._%+-]+)@([a-zA-Z0-9.-]+)\.([a-zA-Z]{2,})$/),
  CHLPhone: new RegExp(/^(56){1}\d{9}$/im),
  allPlus: new RegExp(/\+/g),
  allSpaces: new RegExp(/\s/g),
  chileanPhone: new RegExp(/^569\d{8}$/),
  realNumber: new RegExp(/^[-+]?[0-9]+(\.[0-9]+)?$/),
  ISODateTimeShortFormat: new RegExp(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+\-]\d{2}:\d{2})?$/),
  timeHHMMSS: new RegExp(/^([01]\d|2[0-3]):([0-5]\d):([0-5]\d)$/),
};
