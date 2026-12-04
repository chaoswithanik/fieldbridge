import { listingLocationConditions } from '../lib/location.js';
import { resolveCropName, searchCropCatalog } from '../../shared/crop-catalog.js';
import { Op, fn, col, literal, where as sqlWhere } from 'sequelize';
import { models } from '../models/index.js';
import { AppError } from '../lib/errors.js';
import { canViewMarketDetails, marketplaceQuery } from '../lib/marketplace-validation.js';

const visibleFields = [
  'id',
  'cropId',
  'varietyId',
  'cropName',
  'quantity',
  'unit',
  'harvestDate',
  'availableDate',
  'district',
  'upazila',
  'photoFilenames',
  'createdAt',
];
const activeWhere = { hiddenByAdmin: false, status: 'active', quantity: { [Op.gt]: 0 } };

// These DECIMAL expressions compare stock and unit prices in the requested unit.
const weightFields = {
  kg: {
    quantity: literal("CASE WHEN CropListing.unit = 'ton' THEN CropListing.quantity * 1000 ELSE CropListing.quantity END"),
    price: literal("CASE WHEN CropListing.unit = 'ton' THEN CropListing.price_per_unit * 0.001 ELSE CropListing.price_per_unit END"),
  },
  ton: {
    quantity: literal("CASE WHEN CropListing.unit = 'kg' THEN CropListing.quantity * 0.001 ELSE CropListing.quantity END"),
    price: literal("CASE WHEN CropListing.unit = 'kg' THEN CropListing.price_per_unit * 1000 ELSE CropListing.price_per_unit END"),
  },
};

function bounds(min, max) {
  return {
    ...(min !== undefined && { [Op.gte]: min }),
    ...(max !== undefined && { [Op.lte]: max }),
  };
}

export function marketFarmerJoin(details = false) {
  return {
    model: models.User,
    as: 'farmer',
    required: true,
    attributes: details ? ['fullName', 'phone'] : [],
    where: { role: 'farmer', blocked: false, phoneVerifiedAt: { [Op.ne]: null } },
    include: [
      {
        model: models.FarmerProfile,
        as: 'farmerProfile',
        required: true,
        attributes: details ? ['farmName'] : [],
      },
    ],
  };
}

export function marketListing(row, fullAccess = false, detail = false) {
  return {
    id: row.id,
    cropId: row.cropId,
    varietyId: row.varietyId,
    cropName: row.cropName,
    quantity: row.quantity,
    unit: row.unit,
    harvestDate: row.harvestDate,
    availableDate: row.availableDate,
    district: row.district,
    upazila: row.upazila,
    createdAt: row.createdAt,
    photos: row.photoFilenames.map((filename) => ({
      url: `/api/marketplace/listings/${row.id}/photos/${filename}`,
    })),
    ...(fullAccess ? { pricePerUnit: row.pricePerUnit } : {}),
    ...(fullAccess && detail
      ? {
          description: row.description,
          farmAddress: row.farmAddress,
          farmer: {
            fullName: row.farmer.fullName,
            phone: row.farmer.phone,
            farmName: row.farmer.farmerProfile.farmName,
            farmAddress: row.farmAddress,
          },
        }
      : {}),
  };
}

export function marketAccess(user) {
  const full = Boolean(canViewMarketDetails(user));
  return { canViewPrices: full, canViewFarmerDetails: full };
}

export async function searchMarketListings(user, query) {
  const full = Boolean(canViewMarketDetails(user));
  const values = marketplaceQuery(query, full);
  const where = { ...activeWhere };
  const conditions = listingLocationConditions(values);
  if (values.category) {
    const category = await models.CropCategory.findByPk(values.category);
    where.cropId = { [Op.in]: category?.cropIds || [] };
  }
  if (values.q) {
    const exact = resolveCropName(values.q);
    const selections = exact ? [exact] : searchCropCatalog(values.q);
    const nameContains = name => sqlWhere(fn('LOCATE', name, col('CropListing.crop_name')), { [Op.gt]: 0 });
    conditions.push({ [Op.or]: [
      exact ? { cropId: null, [Op.or]: [...new Set([values.q, exact.cropName])].map(nameContains) } : nameContains(values.q),
      ...selections.map(({ cropId, varietyId }) => ({ cropId, ...(varietyId ? { varietyId } : {}) })),
    ] });
  }
  if (conditions.length) where[Op.and] = conditions;
  for (const [field, min, max] of [
    ['harvestDate', 'harvestFrom', 'harvestTo'],
    ['availableDate', 'availableFrom', 'availableTo'],
  ]) {
    if (values[min] !== undefined || values[max] !== undefined)
      where[field] = bounds(values[min], values[max]);
  }
  const weight = weightFields[values.unit];
  const quantity = weight?.quantity ?? col('CropListing.quantity');
  const price = weight?.price ?? col('CropListing.price_per_unit');
  const stockWhere = { ...where };
  if (values.unit) stockWhere.unit = weight ? { [Op.in]: ['kg', 'ton'] } : values.unit;
  const stockConditions = [...conditions];
  if (values.minQuantity !== undefined || values.maxQuantity !== undefined)
    stockConditions.push(sqlWhere(quantity, bounds(values.minQuantity, values.maxQuantity)));
  if (values.minPrice !== undefined || values.maxPrice !== undefined)
    stockConditions.push(sqlWhere(price, bounds(values.minPrice, values.maxPrice)));
  if (stockConditions.length) stockWhere[Op.and] = stockConditions;
  const orders = {
    newest: ['createdAt', 'DESC'],
    available_asc: ['availableDate', 'ASC'],
    harvest_asc: ['harvestDate', 'ASC'],
    price_asc: [price, 'ASC'],
    price_desc: [price, 'DESC'],
    quantity_desc: [quantity, 'DESC'],
  };
  const [{ rows, count }, pieceAlternative] = await Promise.all([models.CropListing.findAndCountAll({
    where: stockWhere,
    attributes: [...visibleFields, ...(full ? ['pricePerUnit'] : [])],
    include: [marketFarmerJoin()],
    limit: 12,
    offset: (values.page - 1) * 12,
    order: [orders[values.sort], ['id', 'DESC']],
  }), weight && models.CropListing.findOne({
    where: { ...where, unit: 'piece' },
    attributes: ['id'],
    include: [marketFarmerJoin()],
  })]);
  return {
    listings: rows.map((row) => marketListing(row, full)),
    total: count,
    hasPieceAlternatives: Boolean(pieceAlternative),
    page: values.page,
    pages: Math.max(1, Math.ceil(count / 12)),
    access: marketAccess(user),
  };
}

export async function findMarketListing(id, { full = false, photo = false } = {}) {
  if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id))
    throw new AppError(404, 'বিজ্ঞাপনটি এখন বাজারে পাওয়া যাচ্ছে না।');
  const row = await models.CropListing.findOne({
    where: { id, ...activeWhere },
    attributes: photo
      ? ['id', 'photoFilenames']
      : [...visibleFields, ...(full ? ['pricePerUnit', 'description', 'farmAddress'] : [])],
    include: [marketFarmerJoin(full && !photo)],
  });
  if (!row) throw new AppError(404, 'বিজ্ঞাপনটি এখন বাজারে পাওয়া যাচ্ছে না।');
  return row;
}
