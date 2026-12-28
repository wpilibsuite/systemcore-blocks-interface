// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview Functions for making zip files.
 * @author alan@porpoiseful.com (Alan Smith)
 */

import JSZip from 'jszip';

/**
 * Returns the date to give JSZip so that the zip file contains the local time of the given date.
 *
 * Times in zip files have no time zone and are shown as local time, but JSZip writes the UTC time.
 */
export function makeZipDate(date: Date): Date {
  return new Date(Date.UTC(
      date.getFullYear(), date.getMonth(), date.getDate(),
      date.getHours(), date.getMinutes(), date.getSeconds()));
}

/**
 * Makes a zip file with the given files, dated now, and returns a blob URL for downloading it.
 *
 * @param files The [fileName, content] pairs.
 */
export async function makeZipBlobUrl(files: Iterable<[string, string]>): Promise<string> {
  const zip = new JSZip();
  const date = makeZipDate(new Date());
  for (const [fileName, content] of files) {
    zip.file(fileName, content, { date });
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  return URL.createObjectURL(blob);
}
