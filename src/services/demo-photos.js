import { constants } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Op } from 'sequelize';
import { models } from '../models/index.js';
import { demoIdentities } from '../lib/demo-identities.js';
import { photoFilenamePattern } from '../lib/listing-validation.js';
import { listingPhotoDirectory } from './listing-photos.js';
import { cropSelection } from '../../shared/crop-catalog.js';

const bundledCrops = new Set(['potato', 'tomato', 'carrot', 'pumpkin', 'cucumber', 'radish', 'corn']);

// Rebuild only missing sample photos, using the filenames already saved in MySQL.
export async function restoreDemoPhotos() {
  const identities = demoIdentities.filter(account => account.role === 'farmer');
  const farmers = await models.User.findAll({
    attributes: ['id'],
    where: { [Op.or]: identities.map(account => ({
      email: account.identifier, phone: account.phone, role: account.role,
      ...(account.id ? { id: account.id } : {}),
    })) },
  });
  const result = { restored: 0, existing: 0, skipped: 0 };
  if (!farmers.length) return result;
  const listings = await models.CropListing.findAll({
    where: { farmerId: farmers.map(farmer => farmer.id) },
    attributes: ['cropId', 'varietyId', 'description', 'photoFilenames'],
  });
  await mkdir(listingPhotoDirectory, { recursive: true });
  for (const listing of listings) {
    const crop = cropSelection(listing.cropId, listing.varietyId);
    const [filename] = listing.photoFilenames;
    // Edited descriptions or photo collections belong to the user's own demo activity.
    if (!crop || !bundledCrops.has(crop.cropId) || listing.photoFilenames.length !== 1 ||
        !photoFilenamePattern.test(filename) ||
        !listing.description.endsWith(` থেকে বাছাই করা ${crop.cropName}। সংগ্রহের আগে সময় জানিয়ে দিন।`)) {
      result.skipped++;
      continue;
    }
    const source = new URL(`../../scripts/demo/crops/${crop.cropId}.webp`, import.meta.url);
    try {
      await copyFile(source, join(listingPhotoDirectory, filename), constants.COPYFILE_EXCL);
      result.restored++;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      result.existing++;
    }
  }
  return result;
}
