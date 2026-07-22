import { DateTime } from "luxon";
import { isEmptyString } from "./validation.util";
import { normalizeText } from "./functions.util";
import { regex } from "./regex";

export enum TimeUnits {
  SECONDS = "SECONDS",
  MINUTES = "MINUTES",
  HOURS = "HOURS",
  DAYS = "DAYS",
}

interface IDate {
  date: string;
}

interface IDateValidation {
  normalizedDate: string;
  isISODate: boolean;
  isISODateTime: boolean;
  isRealDate: boolean;
  age: number | undefined;
}

export const calculateElapsedDays = (params: {
  startDate: string;
  endDate?: string;
}): number => {
  const { startDate, endDate } = params;
  const date1 = new Date(startDate);
  const date2 = endDate ? new Date(endDate) : new Date();

  if (isNaN(date1.getTime()) || isNaN(date2.getTime())) {
    throw new Error(
      "Alguna de las fechas ingresadas no es válida. Formato esperado: 'YYYY-MM-DD'"
    );
  }

  const msDifference = date2.getTime() - date1.getTime();
  return Math.floor(msDifference / (1000 * 60 * 60 * 24));
};

/**
 * Calculates the elapsed time between a given date and the current date in the specified time unit.
 * @param {string} date - The date string in 'YYYY-MM-DD' format to calculate the elapsed time from.
 * @param {TimeUnits} unit - The unit of time to return the elapsed time in (e.g., seconds, minutes, hours, days).
 * @returns {number} - The elapsed time in the specified unit.
 * @throws {Error} - Throws an error if the provided date is invalid or if an invalid time unit is provided. */
export const calculateElapsedTime = (date: string, unit: TimeUnits): number => {
  const sentDate: DateTime = convertToLocalTimeZone(new Date(date));
  const currentDate: DateTime = convertToLocalTimeZone();

  if (isNaN(sentDate.toMillis())) {
    throw new Error(
      "The entered date is not valid. Expected format: 'YYYY-MM-DD'"
    );
  }

  const timeConverter: object = {
    [TimeUnits.SECONDS]: () => Math.floor(msDifference / 1000),
    [TimeUnits.MINUTES]: () => Math.floor(msDifference / (1000 * 60)),
    [TimeUnits.HOURS]: () => Math.floor(msDifference / (1000 * 60 * 60)),
    [TimeUnits.DAYS]: () => Math.floor(msDifference / (1000 * 60 * 60 * 24)),
  };

  const msDifference: number = currentDate.toMillis() - sentDate.toMillis();

  if (typeof timeConverter[unit] !== "function") {
    throw new Error("No valid unit time provided");
  }

  return timeConverter[unit]();
};

/**
 * Returns the current ISO date in string format
 * @returns The current ISO date */
export const getCurrentISODate = (): string => {
  return convertToLocalTimeZone().toISO();
};

/**
 * Converts a provided Date or the current date to the specified or default time zone
 * If the input date is invalid or not provided, it defaults to the current date */
const convertToLocalTimeZone = (inputDate?: Date): DateTime => {
  const timeZone: string = process.env.TIMEZONE || "UTC";
  const validDate: Date = validateAndPrepareDate(inputDate);

  return adjustDateToTimeZone({
    date: validDate,
    timeZone,
  });
};

/**
 * Validates the provided date object and ensures it is a proper Date instance
 * If the input date is not provided or is invalid (e.g., NaN), defaults to the current date */
const validateAndPrepareDate = (inputDate?: Date): Date => {
  if (!inputDate || isNaN(inputDate.getTime())) {
    return new Date();
  }

  return inputDate;
};

/**
 * Adjusts the given date to the specified time zone
 * @returns The adjusted date in the specified time zone */
const adjustDateToTimeZone = (params: {
  date: Date;
  timeZone: string;
}): DateTime => {
  const { date, timeZone } = params;
  return DateTime.fromJSDate(date, { zone: timeZone });
};

/** Extracts the date portion from an ISO date-time string */
const exctractISODate = ({ date }: IDate): string | undefined => {
  if (isEmptyString(date)) return undefined;

  const isISODateFormat: boolean = isISODate({ date });
  const isISODateTimeFormat: boolean = isISODateTime({ date });

  if (!isISODateFormat && !isISODateTimeFormat) return undefined;

  if (isISODateFormat) {
    return date;
  } else {
    const { 0: ISODate } = date.split("T");
    return ISODate;
  }
};

/** Determines if the provided date string is in ISO 8601 date format */
const isISODate = ({ date }: IDate): boolean => {
  if (isEmptyString(date)) return false;
  const { ISODateFormat } = regex;
  return ISODateFormat.test(date);
};

/** Determines if the provided date string is in ISO 8601 date-time format */
const isISODateTime = ({ date }: IDate): boolean => {
  if (isEmptyString(date)) return false;
  const { ISODateTimeFormat } = regex;
  return ISODateTimeFormat.test(date);
};

/** Checks if a given date string represents a real calendar date */
const isRealDate = ({ date: _date }: IDate): boolean => {
  if (isEmptyString(_date)) return false;

  const date: string = isISODateTime({ date: _date })
    ? exctractISODate({ date: _date })
    : _date;

  const [year, month, day] = date.split("-");
  const parsedYear: number = Number(year);
  const parsedMonth: number = Number(month);
  const parsedDay: number = Number(day);
  const newDate: Date = new Date(parsedYear, parsedMonth - 1, parsedDay);

  return (
    newDate.getFullYear() == parsedYear &&
    newDate.getMonth() + 1 == parsedMonth &&
    newDate.getDate() == parsedDay
  );
};

/** Calculates the age in years from a given date to the current date */
const calculateAge = ({ date }: IDate): number | undefined => {
  const isoDate: string | undefined = exctractISODate({ date });
  if (!isoDate) return undefined;

  const currentDate: Date = new Date();
  const birthDate: Date = new Date(isoDate);

  let yearsOld: number = currentDate.getFullYear() - birthDate.getFullYear();
  const currentMonth: number = currentDate.getMonth() + 1;
  const birthMonth: number = birthDate.getMonth() + 1;
  const birthMonthHasPassed: boolean = birthMonth > currentMonth;
  const isBirthDayMonth: boolean = birthMonth === currentMonth;
  const birthDayHasPassed: boolean =
    birthDate.getDate() > currentDate.getDate();

  if (birthMonthHasPassed || (isBirthDayMonth && birthDayHasPassed)) {
    yearsOld--;
  }

  return yearsOld < 0 ? 0 : yearsOld;
};

/** Validates an ISO date-time string and provides detailed information about its correctness */
export const checkISODateTime = ({ date: _date }: IDate): IDateValidation => {
  if (isEmptyString(_date)) return undefined;
  const date: string | undefined = normalizeText(_date);

  return {
    normalizedDate: date,
    isISODate: isISODate({ date }) ?? null,
    isISODateTime: isISODateTime({ date }) ?? null,
    isRealDate: isRealDate({ date }) ?? null,
    age: calculateAge({ date }) ?? null,
  };
};

/** Gets the current date adjusted to the local time zone */
export const getCurrentDate = (): DateTime => {
  return convertToLocalTimeZone();
};

/**
 * Checks if the first date is later than the second date
 * @returns True if the first date is later than the second date, false otherwise */
export const isFirstDateLater = (params: {
  firstDate: string;
  secondDate: string;
}): boolean => {
  const { firstDate, secondDate } = params;

  if (!firstDate || !secondDate) {
    return false;
  }

  const {
    isISODate: isFirstISODate,
    isISODateTime: isFirstISODateTime,
    isRealDate: isFirstRealDate,
  } = checkISODateTime({ date: firstDate });

  if (!isFirstISODate && !isFirstISODateTime && !isFirstRealDate) {
    return false;
  }

  const {
    isISODate: isSecondISODate,
    isISODateTime: isSecondISODateTime,
    isRealDate: isSecondRealDate,
  } = checkISODateTime({ date: secondDate });

  if (!isSecondISODate && !isSecondISODateTime && !isSecondRealDate) {
    return false;
  }

  const firstDateTime = new Date(removeTimeFromISODate(firstDate)).getTime();
  const secondDateTime = new Date(removeTimeFromISODate(secondDate)).getTime();

  return firstDateTime > secondDateTime;
};

export const removeTimeFromISODate = (date: string): string => {
  if (isEmptyString(date)) return date;

  const isISODateTimeFormat: boolean = isISODateTime({ date });

  if (isISODateTimeFormat) {
    const [ISODate] = date.split("T");
    return ISODate;
  }
  const isISODateFormat: boolean = isISODate({ date });

  if (isISODateFormat) {
    return date;
  }

  const isValidDate: boolean = isRealDate({ date });

  if (isValidDate) {
    const [year, month, day] = date.split("-");
    return `${year}-${month}-${day}`;
  }

  const isValidDateTime: boolean = isRealDate({ date: date.replace("T", " ") });

  if (isValidDateTime) {
    const [year, month, day] = date.replace("T", " ").split(" ");
    return `${year}-${month}-${day}`;
  }

  return date;
};

export const formatToDDMMYYYY = (date: string): string => {
  if (isEmptyString(date)) return date;

  const { ISODateTimeFormat } = regex;

  if (!ISODateTimeFormat.test(date)) return date;

  const [_date] = date.split("T");
  const [year, month, day] = _date.split("-");
  return `${day}${month}${year}`;
};

export const isTimeInRange = (params: {
  currentDate: string;
  startTime: string;
  endTime: string;
}): boolean => {
  const { currentDate, startTime, endTime } = params;
  const date = new Date(currentDate);
  const hours = date.getHours().toString().padStart(2, "0");
  const minutes = date.getMinutes().toString().padStart(2, "0");
  const time = `${hours}:${minutes}`;
  return time >= startTime && time <= endTime;
};

export const isIsoHourGreater = (params: {
  isoDate: string,
  timeHHMMSS: string,
}): boolean => {
  const { isoDate, timeHHMMSS } = params;
  const { ISODateTimeShortFormat, timeHHMMSS: timeHHMMSSExp } = regex;
  const isoMatch = isoDate.match(ISODateTimeShortFormat);

  if (!isoMatch) return false;

  const [, , ih, im, is] = isoMatch;
  const timeMatch = timeHHMMSS.match(timeHHMMSSExp);

  if (!timeMatch) return false;

  const isoSecs = Number(ih) * 3600 + Number(im) * 60 + Number(is);
  const tSecs = Number(timeMatch[1]) * 3600 + Number(timeMatch[2]) * 60 + Number(timeMatch[3]);
  return isoSecs < tSecs;
}

/**
 * Converts a Unix timestamp to an ISO 8601 string.
 * If the Unix timestamp is in seconds (less than 1e12), it will be converted to milliseconds */
export const convertUnixToISO = (unixTimestamp: number): string => {
  if (unixTimestamp < 1e12) {
    unixTimestamp *= 1000;
  }
  return DateTime.fromMillis(unixTimestamp).toISO({
    suppressMilliseconds: false,
  });
};

export type DayName =
  | "domingo" | "lunes" | "martes" | "miercoles" | "miércoles" | "jueves" | "viernes" | "sabado" | "sábado"
  | "sunday" | "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday";

/**
 * Convierte un nombre de día a su índice numérico (0=domingo, 6=sábado).
 */
const convertDayNameToIndex = (dayName: DayName): number => {
  const normalizedName = dayName.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
  const dayNameMap: Record<string, number> = {
    domingo: 0, sunday: 0,
    lunes: 1, monday: 1,
    martes: 2, tuesday: 2,
    miercoles: 3, wednesday: 3,
    jueves: 4, thursday: 4,
    viernes: 5, friday: 5,
    sabado: 6, saturday: 6,
  };
  if (!(normalizedName in dayNameMap)) {
    throw new Error(`Día inválido: ${dayName}`);
  }
  return dayNameMap[normalizedName];
};

/**
 * Ensures a number is always represented with two digits.
 */
const padTwoDigits = (num: number): string => String(num).padStart(2, "0");

/**
 * Adds days to an ISO date, sets a specific time, and skips any blocked days.
 *
 * @param isoDate - ISO8601 formatted date string (YYYY-MM-DDTHH:mm:ss)
 * @param daysToAdd - Number of days to add
 * @param targetTime - Target time in HH:mm:ss format
 * @param blockedDays - List of day names to skip (e.g., "saturday", "sunday")
 * @returns The next allowed date in ISO8601 format (without timezone or milliseconds)
 *
 * @example
 * calculateNextAllowedDate("2025-08-15T13:12:45", 1, "12:00:00", ["saturday", "sunday"]);
 * Returns: "2025-08-18T12:00:00"
 */
export const calculateNextAllowedDate = (params: {
  isoDate: string,
  daysToAdd: number,
  targetTime: string,
  blockedDays: DayName[],
}): string => {
  const { isoDate, daysToAdd, targetTime, blockedDays } = params;
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d):([0-5]\d)$/.exec(targetTime);
  if (!timeMatch) {
    throw new Error("targetTime inválido (HH:mm:ss)");
  }
  const [, targetHours, targetMinutes, targetSeconds] = timeMatch;

  const initialDate = new Date(isoDate);
  if (isNaN(initialDate.getTime())) {
    throw new Error("isoDate inválido");
  }

  const adjustedDate = new Date(initialDate);
  adjustedDate.setDate(adjustedDate.getDate() + daysToAdd);
  adjustedDate.setHours(Number(targetHours), Number(targetMinutes), Number(targetSeconds), 0);

  const blockedDayIndexes = new Set<number>(blockedDays.map(convertDayNameToIndex));

  while (blockedDayIndexes.has(adjustedDate.getDay())) {
    adjustedDate.setDate(adjustedDate.getDate() + 1);
  }

  const year = adjustedDate.getFullYear();
  const month = padTwoDigits(adjustedDate.getMonth() + 1);
  const day = padTwoDigits(adjustedDate.getDate());
  const hour = padTwoDigits(adjustedDate.getHours());
  const minute = padTwoDigits(adjustedDate.getMinutes());
  const second = padTwoDigits(adjustedDate.getSeconds());

  return `${year}-${month}-${day}T${hour}:${minute}:${second}`;
}

export const addSecondsToISODate = (params: {
  date: string,
  seconds: number
}): string | undefined => {
  const { date, seconds } = params;
  const time: number = Date.parse(date);
  if (Number.isNaN(time)) return undefined;
  const deltaMs: number = Math.round(seconds * 1000);
  return new Date(time + deltaMs).toISOString();
}
