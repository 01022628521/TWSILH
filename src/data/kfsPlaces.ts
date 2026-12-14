import { KFS_CENTERS, getCenterById } from './kfsLocations';
import {
  PricingVehicleKey,
  ServiceType,
  VehiclePricingConfig,
  VehicleType,
} from '../types';

export interface KfsPlaceSuggestion {
  id: string;
  name: string;
  subtitle: string;
  centerId: string;
  centerName: string;
  category:
    | 'city'
    | 'landmark'
    | 'station'
    | 'village'
    | 'university'
    | 'hospital'
    | 'osm'
    | 'photon'
    | 'pin'
    | 'custom';
  lat: number;
  lng: number;
  keywords: string[];
  source: 'local' | 'nominatim' | 'photon' | 'pin' | 'custom';
  isCustomAddress?: boolean;
}

// Strict Kafr El-Sheikh Governorate bounding box for Nominatim & Photon filtering
// viewbox: left(lonMin),top(latMax),right(lonMax),bottom(latMin)
export const KFS_BOUNDS = {
  latMin: 30.95,
  latMax: 31.65,
  lngMin: 30.3,
  lngMax: 31.4,
};

export const KFS_DEFAULT_CENTER: [number, number] = [31.1107, 30.9388];

export const KFS_PLACES_DATASET: KfsPlaceSuggestion[] = [
  // === مدينة ومركز كفر الشيخ ===
  {
    id: 'kfs_city_center',
    name: 'كفر الشيخ (وسط المدينة)',
    subtitle: 'مدينة كفر الشيخ · قلب العاصمة',
    centerId: 'kfs_city',
    centerName: 'مدينة كفر الشيخ',
    category: 'city',
    lat: 31.1107,
    lng: 30.9388,
    keywords: ['كفر الشيخ', 'وسط البلد', 'المحافظة'],
    source: 'local',
  },
  {
    id: 'kfs_uni',
    name: 'جامعة كفر الشيخ',
    subtitle: 'مدينة كفر الشيخ · البوابة الرئيسية والمستشفى الجامعي',
    centerId: 'kfs_city',
    centerName: 'مدينة كفر الشيخ',
    category: 'university',
    lat: 31.0942,
    lng: 30.9469,
    keywords: ['جامعه كفر الشيخ', 'الجامعه', 'كليه', 'المستشفى الجامعي', 'طريق سخا'],
    source: 'local',
  },
  {
    id: 'kfs_station_main',
    name: 'موقف كفر الشيخ العمومي',
    subtitle: 'مدينة كفر الشيخ · مجمع المواقف الرئيسي',
    centerId: 'kfs_city',
    centerName: 'مدينة كفر الشيخ',
    category: 'station',
    lat: 31.1088,
    lng: 30.9502,
    keywords: ['مجمع المواقف', 'موقف العمومي', 'موقف المحافظه'],
    source: 'local',
  },
  {
    id: 'kfs_general_hosp',
    name: 'المستشفى العام بكفر الشيخ',
    subtitle: 'مدينة كفر الشيخ · مستشفى كفر الشيخ العام',
    centerId: 'kfs_city',
    centerName: 'مدينة كفر الشيخ',
    category: 'hospital',
    lat: 31.1135,
    lng: 30.9372,
    keywords: ['مستشفى كفر الشيخ العام', 'المستشفي العام', 'طوارئ'],
    source: 'local',
  },
  {
    id: 'kfs_train_station',
    name: 'محطة قطار كفر الشيخ',
    subtitle: 'مدينة كفر الشيخ · ميدان المحطة',
    centerId: 'kfs_city',
    centerName: 'مدينة كفر الشيخ',
    category: 'station',
    lat: 31.1146,
    lng: 30.9412,
    keywords: ['السكة الحديد', 'محطه القطار', 'القطر'],
    source: 'local',
  },
  {
    id: 'kfs_nabawy',
    name: 'شارع النبوي المهندس',
    subtitle: 'مدينة كفر الشيخ · حي شرق',
    centerId: 'kfs_city',
    centerName: 'مدينة كفر الشيخ',
    category: 'landmark',
    lat: 31.1165,
    lng: 30.9445,
    keywords: ['النبوى المهندس', 'مديرية الامن', 'شارع الخليفة المأمون'],
    source: 'local',
  },
  {
    id: 'kfs_47_square',
    name: 'ميدان الـ 47',
    subtitle: 'مدينة كفر الشيخ · ميدان الشهيد عبد المنعم رياض',
    centerId: 'kfs_city',
    centerName: 'مدينة كفر الشيخ',
    category: 'landmark',
    lat: 31.1112,
    lng: 30.9355,
    keywords: ['ال47', 'ميدان 47', 'ميدان النصر'],
    source: 'local',
  },
  {
    id: 'kfs_sakha',
    name: 'حي سخا',
    subtitle: 'مدينة كفر الشيخ · منطقة سخا والبحوث',
    centerId: 'kfs_city',
    centerName: 'مدينة كفر الشيخ',
    category: 'landmark',
    lat: 31.0885,
    lng: 30.9435,
    keywords: ['سخا', 'بحوث سخا', 'كوبري سخا'],
    source: 'local',
  },
  {
    id: 'kfs_taqseem4',
    name: 'تقسيم 4',
    subtitle: 'مدينة كفر الشيخ · حي غرب',
    centerId: 'kfs_city',
    centerName: 'مدينة كفر الشيخ',
    category: 'landmark',
    lat: 31.1191,
    lng: 30.9324,
    keywords: ['تقسيم ٤', 'تقسيم 4', 'حي غرب'],
    source: 'local',
  },
  {
    id: 'kfs_taqseem2',
    name: 'تقسيم 2 وتقسيم المحافظة',
    subtitle: 'مدينة كفر الشيخ · ديوان عام المحافظة',
    centerId: 'kfs_city',
    centerName: 'مدينة كفر الشيخ',
    category: 'landmark',
    lat: 31.1172,
    lng: 30.9285,
    keywords: ['تقسيم ٢', 'تقسيم 2', 'ديوان المحافظة', 'مديرية التربيه والتعليم'],
    source: 'local',
  },
  {
    id: 'kfs_stadium',
    name: 'الاستاد الرياضي بكفر الشيخ',
    subtitle: 'مدينة كفر الشيخ · طريق الاستاد',
    centerId: 'kfs_city',
    centerName: 'مدينة كفر الشيخ',
    category: 'landmark',
    lat: 31.1194,
    lng: 30.9312,
    keywords: ['استاد كفر الشيخ', 'نادي كفر الشيخ', 'الصالة المغطاة'],
    source: 'local',
  },
  {
    id: 'kfs_qantara',
    name: 'القنطرة البيضاء',
    subtitle: 'مدينة كفر الشيخ · حي القنطرة',
    centerId: 'kfs_city',
    centerName: 'مدينة كفر الشيخ',
    category: 'village',
    lat: 31.124,
    lng: 30.921,
    keywords: ['القنطره', 'القنطرة البيضا'],
    source: 'local',
  },
  {
    id: 'kfs_meet_alwan',
    name: 'ميت علوان',
    subtitle: 'مدينة كفر الشيخ · شرق المدينة',
    centerId: 'kfs_city',
    centerName: 'مدينة كفر الشيخ',
    category: 'village',
    lat: 31.1142,
    lng: 30.9554,
    keywords: ['ميت علوان', 'منطقة ميت علوان'],
    source: 'local',
  },
  {
    id: 'kfs_sawalha',
    name: 'منطقة الصوالحة',
    subtitle: 'مدينة كفر الشيخ · حي الصوالحة',
    centerId: 'kfs_city',
    centerName: 'مدينة كفر الشيخ',
    category: 'landmark',
    lat: 31.1052,
    lng: 30.9281,
    keywords: ['الصوالحه'],
    source: 'local',
  },
  {
    id: 'kfs_arimoun',
    name: 'قرية أريمون',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'مركز كفر الشيخ',
    category: 'village',
    lat: 31.138,
    lng: 30.902,
    keywords: ['اريمون', 'قريه اريمون'],
    source: 'local',
  },
  {
    id: 'kfs_mahalet_mousa',
    name: 'قرية محلة موسى',
    subtitle: 'مركز كفر الشيخ · طريق الرياض',
    centerId: 'kfs_city',
    centerName: 'مركز كفر الشيخ',
    category: 'village',
    lat: 31.1582,
    lng: 30.9321,
    keywords: ['محله موسي', 'محلة موسي'],
    source: 'local',
  },
  {
    id: 'kfs_hamrawy',
    name: 'قرية الحمراوي',
    subtitle: 'مركز كفر الشيخ · طريق المحلة',
    centerId: 'kfs_city',
    centerName: 'مركز كفر الشيخ',
    category: 'village',
    lat: 31.064,
    lng: 30.961,
    keywords: ['الحمراوى'],
    source: 'local',
  },
  {
    id: 'kfs_sahayt',
    name: 'قرية السحايت',
    subtitle: 'مركز كفر الشيخ · طريق سيدي غازي',
    centerId: 'kfs_city',
    centerName: 'مركز كفر الشيخ',
    category: 'village',
    lat: 31.1292,
    lng: 30.9881,
    keywords: ['السحايت', 'قريه السحايت'],
    source: 'local',
  },
  {
    id: 'kfs_qaraga',
    name: 'قرية قراجة',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'مركز كفر الشيخ',
    category: 'village',
    lat: 31.0841,
    lng: 30.9682,
    keywords: ['قراجه', 'قريه قراجه'],
    source: 'local',
  },
  {
    id: 'kfs_mahalet_qasab',
    name: 'قرية محلة القصب',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'مركز كفر الشيخ',
    category: 'village',
    lat: 31.1065,
    lng: 30.8892,
    keywords: ['محله القصب'],
    source: 'local',
  },
  {
    id: 'kfs_doqolat',
    name: 'قرية دقلت',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'مركز كفر الشيخ',
    category: 'village',
    lat: 31.1485,
    lng: 30.9712,
    keywords: ['دقلت'],
    source: 'local',
  },

  // === دسوق ===
  {
    id: 'desouk_ibrahim',
    name: 'دسوق — ميدان سيدي إبراهيم الدسوقي',
    subtitle: 'مدينة دسوق · المسجد الإبراهيمي',
    centerId: 'desouk',
    centerName: 'دسوق',
    category: 'city',
    lat: 31.131,
    lng: 30.646,
    keywords: ['دسوق', 'مسجد ابراهيم الدسوقي', 'الدسوقى'],
    source: 'local',
  },
  {
    id: 'desouk_station',
    name: 'موقف دسوق العمومي ومحطة القطار',
    subtitle: 'مركز دسوق · المحطة والموقف',
    centerId: 'desouk',
    centerName: 'دسوق',
    category: 'station',
    lat: 31.136,
    lng: 30.652,
    keywords: ['موقف دسوق', 'محطة قطار دسوق'],
    source: 'local',
  },
  {
    id: 'desouk_hosp',
    name: 'مستشفى دسوق العام',
    subtitle: 'مدينة دسوق · شارع المستشفى',
    centerId: 'desouk',
    centerName: 'دسوق',
    category: 'hospital',
    lat: 31.1338,
    lng: 30.6502,
    keywords: ['مستشفي دسوق'],
    source: 'local',
  },
  {
    id: 'desouk_shabas',
    name: 'قرية شباس الشهداء',
    subtitle: 'مركز دسوق',
    centerId: 'desouk',
    centerName: 'دسوق',
    category: 'village',
    lat: 31.158,
    lng: 30.728,
    keywords: ['شباس الشهداء'],
    source: 'local',
  },
  {
    id: 'desouk_mahalet_diyay',
    name: 'قرية محلة دياي',
    subtitle: 'مركز دسوق · طريق النيل',
    centerId: 'desouk',
    centerName: 'دسوق',
    category: 'village',
    lat: 31.1882,
    lng: 30.7285,
    keywords: ['محله دياي', 'محلة دياى'],
    source: 'local',
  },
  {
    id: 'desouk_shaba',
    name: 'قرية شابة',
    subtitle: 'مركز دسوق',
    centerId: 'desouk',
    centerName: 'دسوق',
    category: 'village',
    lat: 31.1065,
    lng: 30.7082,
    keywords: ['شابه', 'قريه شابه'],
    source: 'local',
  },
  {
    id: 'desouk_sanhour',
    name: 'قرية سنهور المدينة',
    subtitle: 'مركز دسوق',
    centerId: 'desouk',
    centerName: 'دسوق',
    category: 'village',
    lat: 31.168,
    lng: 30.692,
    keywords: ['سنهور المدينه'],
    source: 'local',
  },

  // === الحامول ===
  {
    id: 'hamoul_city',
    name: 'الحامول (وسط المدينة)',
    subtitle: 'مركز الحامول · شارع العاشر من رمضان',
    centerId: 'hamoul',
    centerName: 'الحامول',
    category: 'city',
    lat: 31.3094,
    lng: 31.1478,
    keywords: ['الحامول', 'العاشر من رمضان', 'مجلس مدينة الحامول'],
    source: 'local',
  },
  {
    id: 'hamoul_station',
    name: 'موقف الحامول العمومي',
    subtitle: 'مركز الحامول · الموقف الرئيسي',
    centerId: 'hamoul',
    centerName: 'الحامول',
    category: 'station',
    lat: 31.3065,
    lng: 31.145,
    keywords: ['موقف الحامول'],
    source: 'local',
  },
  {
    id: 'hamoul_sugar',
    name: 'مصنع سكر الحامول (الدلتا للسكر)',
    subtitle: 'مركز الحامول · طريق بلطيم',
    centerId: 'hamoul',
    centerName: 'الحامول',
    category: 'landmark',
    lat: 31.3315,
    lng: 31.158,
    keywords: ['شركة الدلتا للسكر', 'مصنع السكر'],
    source: 'local',
  },
  {
    id: 'hamoul_hosp',
    name: 'مستشفى الحامول المركزي',
    subtitle: 'مركز الحامول · حي المستشفى',
    centerId: 'hamoul',
    centerName: 'الحامول',
    category: 'hospital',
    lat: 31.312,
    lng: 31.151,
    keywords: ['مستشفي الحامول'],
    source: 'local',
  },
  {
    id: 'hamoul_kafr_sharqi',
    name: 'قرية الكفر الشرقي',
    subtitle: 'مركز الحامول',
    centerId: 'hamoul',
    centerName: 'الحامول',
    category: 'village',
    lat: 31.269,
    lng: 31.132,
    keywords: ['الكفر الشرقى', 'الحامول'],
    source: 'local',
  },
  {
    id: 'hamoul_arab',
    name: 'حامول العرب',
    subtitle: 'مركز الحامول · قرية حامول العرب',
    centerId: 'hamoul',
    centerName: 'الحامول',
    category: 'village',
    lat: 31.2985,
    lng: 31.138,
    keywords: ['الحامول - حامول العرب', 'الحامول حامول العرب', 'قرية حامول العرب'],
    source: 'local',
  },
  {
    id: 'hamoul_zaafaran',
    name: 'قرية الزعفران',
    subtitle: 'مركز الحامول',
    centerId: 'hamoul',
    centerName: 'الحامول',
    category: 'village',
    lat: 31.3445,
    lng: 31.119,
    keywords: ['الزعفران', 'الحامول الزعفران'],
    source: 'local',
  },
  {
    id: 'hamoul_tira',
    name: 'قرية تيرة',
    subtitle: 'مركز الحامول',
    centerId: 'hamoul',
    centerName: 'الحامول',
    category: 'village',
    lat: 31.242,
    lng: 31.175,
    keywords: ['تيرة', 'تيره', 'الحامول تيرة'],
    source: 'local',
  },
  {
    id: 'hamoul_manawfa',
    name: 'قرية المناوفة',
    subtitle: 'مركز الحامول',
    centerId: 'hamoul',
    centerName: 'الحامول',
    category: 'village',
    lat: 31.318,
    lng: 31.132,
    keywords: ['المناوفة', 'المناوفه', 'الحامول المناوفة'],
    source: 'local',
  },
  {
    id: 'hamoul_banain',
    name: 'قرية البنائين',
    subtitle: 'مركز الحامول',
    centerId: 'hamoul',
    centerName: 'الحامول',
    category: 'village',
    lat: 31.294,
    lng: 31.164,
    keywords: ['البنائين', 'البناين', 'الحامول البنائين'],
    source: 'local',
  },
  {
    id: 'hamoul_kom_hagar',
    name: 'قرية كوم الحجر',
    subtitle: 'مركز الحامول',
    centerId: 'hamoul',
    centerName: 'الحامول',
    category: 'village',
    lat: 31.281,
    lng: 31.178,
    keywords: ['كوم الحجر', 'الحامول كوم الحجر'],
    source: 'local',
  },
  {
    id: 'hamoul_abadia',
    name: 'قرية الأبعادية',
    subtitle: 'مركز الحامول',
    centerId: 'hamoul',
    centerName: 'الحامول',
    category: 'village',
    lat: 31.351,
    lng: 31.148,
    keywords: ['الابعاديه', 'الأبعادية', 'الحامول الابعادية'],
    source: 'local',
  },
  {
    id: 'hamoul_sahayt',
    name: 'السحايت (الحامول)',
    subtitle: 'مركز الحامول · قرية السحايت',
    centerId: 'hamoul',
    centerName: 'الحامول',
    category: 'village',
    lat: 31.321,
    lng: 31.176,
    keywords: ['السحايت الحامول', 'عزبة السحايت', 'الحامول السحايت'],
    source: 'local',
  },
  {
    id: 'hamoul_taftish',
    name: 'قرية التفتيش (الحامول)',
    subtitle: 'مركز الحامول · التفتيش',
    centerId: 'hamoul',
    centerName: 'الحامول',
    category: 'village',
    lat: 31.339,
    lng: 31.162,
    keywords: ['التفتيش', 'تفتيش الحامول', 'الحامول التفتيش'],
    source: 'local',
  },
  {
    id: 'hamoul_abu_sekeen',
    name: 'قرية أبو سكين',
    subtitle: 'مركز الحامول',
    centerId: 'hamoul',
    centerName: 'الحامول',
    category: 'village',
    lat: 31.376,
    lng: 31.134,
    keywords: ['ابو سكين', 'أبو سكين', 'الحامول ابو سكين'],
    source: 'local',
  },
  {
    id: 'hamoul_khashaa',
    name: 'قرية الخاشعة',
    subtitle: 'مركز الحامول',
    centerId: 'hamoul',
    centerName: 'الحامول',
    category: 'village',
    lat: 31.425,
    lng: 31.149,
    keywords: ['الخاشعة', 'الخاشعه', 'الحامول الخاشعة'],
    source: 'local',
  },

  // === بلطيم والبرلس ===
  {
    id: 'baltim_city',
    name: 'مدينة بلطيم (السوق الرئيسي)',
    subtitle: 'مركز البرلس · بلطيم',
    centerId: 'baltim',
    centerName: 'بلطيم',
    category: 'city',
    lat: 31.5514,
    lng: 31.0914,
    keywords: ['بلطيم', 'سوق بلطيم', 'البرلس'],
    source: 'local',
  },
  {
    id: 'baltim_resort',
    name: 'مصيف بلطيم (النرجس والأمل والفنار)',
    subtitle: 'مركز البرلس · كورنيش مصيف بلطيم',
    centerId: 'baltim',
    centerName: 'بلطيم',
    category: 'landmark',
    lat: 31.592,
    lng: 31.119,
    keywords: ['مصيف بلطيم', 'شاطئ النرجس', 'شاطئ الامل', 'ميدان الفنار', 'المصيف'],
    source: 'local',
  },
  {
    id: 'baltim_station',
    name: 'موقف بلطيم العمومي',
    subtitle: 'مركز البرلس · مدخل بلطيم',
    centerId: 'baltim',
    centerName: 'بلطيم',
    category: 'station',
    lat: 31.547,
    lng: 31.089,
    keywords: ['موقف بلطيم'],
    source: 'local',
  },
  {
    id: 'baltim_hosp',
    name: 'مستشفى بلطيم التخصصي',
    subtitle: 'مركز البرلس · بلطيم',
    centerId: 'baltim',
    centerName: 'بلطيم',
    category: 'hospital',
    lat: 31.554,
    lng: 31.094,
    keywords: ['مستشفي بلطيم'],
    source: 'local',
  },
  {
    id: 'borollos_borg',
    name: 'برج البرلس',
    subtitle: 'مركز البرلس · البوغاز والكورنيش',
    centerId: 'baltim',
    centerName: 'البرلس',
    category: 'city',
    lat: 31.578,
    lng: 30.985,
    keywords: ['البرلس', 'بوغاز البرلس', 'ميناء البرلس'],
    source: 'local',
  },

  // === بيلا ===
  {
    id: 'biela_city',
    name: 'بيلا (ميدان التحرير وموقف بيلا)',
    subtitle: 'مركز بيلا · وسط المدينة ومحطة القطار',
    centerId: 'biela',
    centerName: 'بيلا',
    category: 'city',
    lat: 31.1753,
    lng: 31.2194,
    keywords: ['بيلا', 'موقف بيلا', 'شارع الجمهورية', 'مستشفى بيلا'],
    source: 'local',
  },
  {
    id: 'biela_abshan',
    name: 'قرية أبشان',
    subtitle: 'مركز بيلا · طريق كفر الشيخ بيلا',
    centerId: 'biela',
    centerName: 'بيلا',
    category: 'village',
    lat: 31.148,
    lng: 31.116,
    keywords: ['ابشان', 'إبشان', 'أبشان'],
    source: 'local',
  },
  {
    id: 'biela_kom_tawil',
    name: 'قرية الكوم الطويل',
    subtitle: 'مركز بيلا',
    centerId: 'biela',
    centerName: 'بيلا',
    category: 'village',
    lat: 31.161,
    lng: 31.158,
    keywords: ['الكوم الطويل', 'قريه الكوم الطويل'],
    source: 'local',
  },

  // === سيدي سالم ===
  {
    id: 'sidi_salem_city',
    name: 'سيدي سالم (الموقف وشارع 23 يوليو)',
    subtitle: 'مركز سيدي سالم · وسط المدينة',
    centerId: 'sidi_salem',
    centerName: 'سيدي سالم',
    category: 'city',
    lat: 31.2697,
    lng: 30.785,
    keywords: ['سيدى سالم', 'موقف سيدي سالم', 'ميدان مجلس المدينة'],
    source: 'local',
  },
  {
    id: 'sidi_salem_hosp',
    name: 'مستشفى سيدي سالم المركزي',
    subtitle: 'مركز سيدي سالم',
    centerId: 'sidi_salem',
    centerName: 'سيدي سالم',
    category: 'hospital',
    lat: 31.272,
    lng: 30.788,
    keywords: ['مستشفي سيدي سالم'],
    source: 'local',
  },
  {
    id: 'sidi_salem_haddadi',
    name: 'قرية الحدادي وتيدة',
    subtitle: 'مركز سيدي سالم',
    centerId: 'sidi_salem',
    centerName: 'سيدي سالم',
    category: 'village',
    lat: 31.326,
    lng: 30.822,
    keywords: ['الحدادى', 'تيده'],
    source: 'local',
  },

  // === قلين ===
  {
    id: 'qellin_city',
    name: 'قلين (المحطة وموقف قلين)',
    subtitle: 'مركز قلين · محطة القطار وشارع جمال عبد الناصر',
    centerId: 'qellin',
    centerName: 'قلين',
    category: 'city',
    lat: 31.0469,
    lng: 30.8556,
    keywords: ['قلين', 'قلين المحطة', 'موقف قلين', 'مستشفى قلين'],
    source: 'local',
  },
  {
    id: 'qellin_kafr_marazqa',
    name: 'قرية كفر المرازقة',
    subtitle: 'مركز قلين',
    centerId: 'qellin',
    centerName: 'قلين',
    category: 'village',
    lat: 31.092,
    lng: 30.862,
    keywords: ['كفر المرازقه', 'قريه كفر المرازقه'],
    source: 'local',
  },
  {
    id: 'qellin_shabas_omeir',
    name: 'قرية شباس عمير',
    subtitle: 'مركز قلين',
    centerId: 'qellin',
    centerName: 'قلين',
    category: 'village',
    lat: 31.084,
    lng: 30.812,
    keywords: ['شباس عمير'],
    source: 'local',
  },

  // === فوه ===
  {
    id: 'fouah_city',
    name: 'فوه (ميدان الكورنيش والموقف)',
    subtitle: 'مركز فوه · كورنيش النيل',
    centerId: 'fouah',
    centerName: 'فوه',
    category: 'city',
    lat: 31.2028,
    lng: 30.5494,
    keywords: ['فوه', 'فوة', 'موقف فوه', 'كوبري فوه'],
    source: 'local',
  },
  {
    id: 'fouah_hosp',
    name: 'مستشفى فوه المركزي',
    subtitle: 'مركز فوه · شارع الفتح',
    centerId: 'fouah',
    centerName: 'فوه',
    category: 'hospital',
    lat: 31.205,
    lng: 30.553,
    keywords: ['مستشفي فوه', 'فوة'],
    source: 'local',
  },

  // === مطوبس ===
  {
    id: 'metobas_city',
    name: 'مطوبس (موقف مطوبس العمومي)',
    subtitle: 'مركز مطوبس · وسط المدينة',
    centerId: 'metobas',
    centerName: 'مطوبس',
    category: 'city',
    lat: 31.2917,
    lng: 30.5206,
    keywords: ['مطوبس', 'كوبري مطوبس', 'شارع بورسعيد'],
    source: 'local',
  },
  {
    id: 'metobas_birimbal',
    name: 'قرية برمبال',
    subtitle: 'مركز مطوبس',
    centerId: 'metobas',
    centerName: 'مطوبس',
    category: 'village',
    lat: 31.3264,
    lng: 30.5312,
    keywords: ['برمبال', 'قريه برمبال'],
    source: 'local',
  },
  {
    id: 'metobas_meniet_morshed',
    name: 'قرية منية المرشد',
    subtitle: 'مركز مطوبس',
    centerId: 'metobas',
    centerName: 'مطوبس',
    category: 'village',
    lat: 31.3622,
    lng: 30.5021,
    keywords: ['منيه المرشد', 'منية المرشد'],
    source: 'local',
  },
  {
    id: 'metobas_borg_mighezel',
    name: 'برج مغيزل والجزيرة الخضراء',
    subtitle: 'مركز مطوبس · الساحل الشمالي',
    centerId: 'metobas',
    centerName: 'مطوبس',
    category: 'village',
    lat: 31.438,
    lng: 30.402,
    keywords: ['برج مغيزل', 'الجزيره الخضراء'],
    source: 'local',
  },

  // === الرياض ===
  {
    id: 'riyadh_city',
    name: 'الرياض (موقف الرياض ومجلس المدينة)',
    subtitle: 'مركز الرياض · طريق كفر الشيخ',
    centerId: 'riyadh',
    centerName: 'الرياض',
    category: 'city',
    lat: 31.2367,
    lng: 30.9469,
    keywords: ['الرياض', 'مستشفى الرياض'],
    source: 'local',
  },
  {
    id: 'riyadh_hafeer',
    name: 'قرية الحفير والأمل',
    subtitle: 'مركز الرياض',
    centerId: 'riyadh',
    centerName: 'الرياض',
    category: 'village',
    lat: 31.345,
    lng: 30.985,
    keywords: ['الحفير', 'الأمل', 'الرياض'],
    source: 'local',
  },
  {
    id: 'riyadh_raseef',
    name: 'قرية الرصيف',
    subtitle: 'مركز الرياض',
    centerId: 'riyadh',
    centerName: 'الرياض',
    category: 'village',
    lat: 31.298,
    lng: 30.935,
    keywords: ['الرصيف', 'الرياض'],
    source: 'local',
  },
  {
    id: 'riyadh_abasha',
    name: 'قرية العباسية',
    subtitle: 'مركز الرياض',
    centerId: 'riyadh',
    centerName: 'الرياض',
    category: 'village',
    lat: 31.262,
    lng: 30.988,
    keywords: ['العباسيه', 'الرياض'],
    source: 'local',
  },
  {
    id: 'sidi_salem_qasaby',
    name: 'قرية القصابي',
    subtitle: 'مركز سيدي سالم',
    centerId: 'sidi_salem',
    centerName: 'سيدي سالم',
    category: 'village',
    lat: 31.318,
    lng: 30.728,
    keywords: ['القصابي', 'القصابى'],
    source: 'local',
  },
  {
    id: 'sidi_salem_warq',
    name: 'قرية الورق ومنشأة عباس',
    subtitle: 'مركز سيدي سالم',
    centerId: 'sidi_salem',
    centerName: 'سيدي سالم',
    category: 'village',
    lat: 31.215,
    lng: 30.778,
    keywords: ['الورق', 'منشأة عباس'],
    source: 'local',
  },
  {
    id: 'sidi_salem_abu_ghoneima',
    name: 'قرية أبو غنيمة',
    subtitle: 'مركز سيدي سالم',
    centerId: 'sidi_salem',
    centerName: 'سيدي سالم',
    category: 'village',
    lat: 31.345,
    lng: 30.695,
    keywords: ['ابو غنيمه', 'أبو غنيمة'],
    source: 'local',
  },
  {
    id: 'qellin_mit_deba',
    name: 'قرية ميت الديبة',
    subtitle: 'مركز قلين',
    centerId: 'qellin',
    centerName: 'قلين',
    category: 'village',
    lat: 31.095,
    lng: 30.805,
    keywords: ['ميت الديبة', 'قلين'],
    source: 'local',
  },
  {
    id: 'qellin_nashart',
    name: 'قرية نشرت',
    subtitle: 'مركز قلين',
    centerId: 'qellin',
    centerName: 'قلين',
    category: 'village',
    lat: 31.062,
    lng: 30.785,
    keywords: ['نشرت', 'قلين'],
    source: 'local',
  },
  {
    id: 'fouah_sindion',
    name: 'قرية سنديون',
    subtitle: 'مركز فوه',
    centerId: 'fouah',
    centerName: 'فوه',
    category: 'village',
    lat: 31.188,
    lng: 30.585,
    keywords: ['سنديون', 'فوه'],
    source: 'local',
  },
  {
    id: 'fouah_qabrit',
    name: 'قرية قبريط',
    subtitle: 'مركز فوه',
    centerId: 'fouah',
    centerName: 'فوه',
    category: 'village',
    lat: 31.228,
    lng: 30.578,
    keywords: ['قبريط', 'فوه'],
    source: 'local',
  },
  {
    id: 'metobas_ibyana',
    name: 'قرية إبيانة',
    subtitle: 'مركز مطوبس',
    centerId: 'metobas',
    centerName: 'مطوبس',
    category: 'village',
    lat: 31.348,
    lng: 30.578,
    keywords: ['ابيانة', 'إبيانة', 'مطوبس'],
    source: 'local',
  },
  {
    id: 'biela_hazeq',
    name: 'قرية الحازق',
    subtitle: 'مركز بيلا',
    centerId: 'biela',
    centerName: 'بيلا',
    category: 'village',
    lat: 31.125,
    lng: 31.175,
    keywords: ['الحازق', 'بيلا'],
    source: 'local',
  },
  {
    id: 'baltim_al_raba',
    name: 'قرية الربع والشهابية',
    subtitle: 'مركز بلطيم والبرلس',
    centerId: 'baltim',
    centerName: 'بلطيم',
    category: 'village',
    lat: 31.515,
    lng: 31.125,
    keywords: ['الربع', 'الشهابية', 'بلطيم'],
    source: 'local',
  },

  // === سيدي غازي ومسير وقرى مركز كفر الشيخ ===
  {
    id: 'sidi_ghazi_city',
    name: 'سيدي غازي (المسجد والسوق العمومي)',
    subtitle: 'مدينة سيدي غازي · طريق كفر الشيخ المحلة',
    centerId: 'sidi_ghazi',
    centerName: 'سيدي غازي',
    category: 'city',
    lat: 31.1897,
    lng: 31.0725,
    keywords: ['سيدى غازى', 'موقف سيدي غازي', 'مسجد سيدي غازي'],
    source: 'local',
  },
  {
    id: 'kfs_miseer',
    name: 'مسير',
    subtitle: 'مركز كفر الشيخ · مدينة مسير',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'city',
    lat: 31.0625,
    lng: 30.9965,
    keywords: ['مسير', 'مدينه مسير'],
    source: 'local',
  },
  {
    id: 'kfs_kafr_hamrawy',
    name: 'قرية كفر الحمراوي',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.057,
    lng: 30.952,
    keywords: ['كفر الحمراوى', 'الحمراوي'],
    source: 'local',
  },
  {
    id: 'kfs_sandala',
    name: 'قرية صندلا',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.041,
    lng: 30.918,
    keywords: ['صندلا'],
    source: 'local',
  },
  {
    id: 'kfs_defriya',
    name: 'قرية دفرية',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.095,
    lng: 30.905,
    keywords: ['دفريه', 'دفرية'],
    source: 'local',
  },
  {
    id: 'kfs_kafr_defriya',
    name: 'قرية كفر دفرية',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.099,
    lng: 30.912,
    keywords: ['كفر دفريه'],
    source: 'local',
  },
  {
    id: 'kfs_shannu',
    name: 'قرية شنو',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.052,
    lng: 31.012,
    keywords: ['شنو'],
    source: 'local',
  },
  {
    id: 'kfs_qarda',
    name: 'قرية القرضا',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.069,
    lng: 30.922,
    keywords: ['القرضا', 'قرضا'],
    source: 'local',
  },
  {
    id: 'kfs_kafr_abu_tabl',
    name: 'قرية كفر أبو طبل',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.119,
    lng: 30.972,
    keywords: ['كفر ابو طبل', 'أبو طبل'],
    source: 'local',
  },
  {
    id: 'kfs_ruwayna',
    name: 'قرية روينة',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.142,
    lng: 30.935,
    keywords: ['روينه', 'روينة'],
    source: 'local',
  },
  {
    id: 'kfs_khadimia',
    name: 'قرية الخادمية',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.146,
    lng: 30.955,
    keywords: ['الخادميه'],
    source: 'local',
  },
  {
    id: 'kfs_abu_tamada',
    name: 'قرية أبو تمادة',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.168,
    lng: 30.978,
    keywords: ['ابو تماده', 'أبو تمادة'],
    source: 'local',
  },
  {
    id: 'kfs_manshaat_safa',
    name: 'قرية منشأة الصفا',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.078,
    lng: 30.991,
    keywords: ['منشاه الصفا', 'منشأة الصفا'],
    source: 'local',
  },
  {
    id: 'kfs_marabeen',
    name: 'قرية المرابعين',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.161,
    lng: 31.028,
    keywords: ['المرابعين'],
    source: 'local',
  },
  {
    id: 'kfs_kafr_marabeen',
    name: 'قرية كفر المرابعين',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.156,
    lng: 31.036,
    keywords: ['كفر المرابعين'],
    source: 'local',
  },
  {
    id: 'kfs_nasra',
    name: 'قرية نصرة',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.124,
    lng: 30.875,
    keywords: ['نصره', 'نصرة'],
    source: 'local',
  },
  {
    id: 'kfs_khodeiry',
    name: 'قرية الخضيري',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.134,
    lng: 30.884,
    keywords: ['الخضيرى', 'الخضيري'],
    source: 'local',
  },
  {
    id: 'kfs_ishaka',
    name: 'قرية إسحاقة',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.076,
    lng: 30.892,
    keywords: ['اسحاقه', 'إسحاقة'],
    source: 'local',
  },
  {
    id: 'kfs_qaraha',
    name: 'قرية قراحة',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.084,
    lng: 30.968,
    keywords: ['قراحه', 'قراجة'],
    source: 'local',
  },
  {
    id: 'kfs_shamarqa',
    name: 'قرية الشمارقة',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.128,
    lng: 30.996,
    keywords: ['الشمارقه'],
    source: 'local',
  },
  {
    id: 'kfs_batita',
    name: 'قرية بطيطة',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.149,
    lng: 31.015,
    keywords: ['بطيطه'],
    source: 'local',
  },
  {
    id: 'kfs_doqmeira',
    name: 'قرية دقميرة',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.174,
    lng: 31.045,
    keywords: ['دقميره'],
    source: 'local',
  },
  {
    id: 'kfs_halafi',
    name: 'قرية الحلاقي',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.163,
    lng: 30.998,
    keywords: ['الحلاقى', 'الحلافي'],
    source: 'local',
  },
  {
    id: 'kfs_matboul',
    name: 'قرية متبول',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.044,
    lng: 30.968,
    keywords: ['متبول'],
    source: 'local',
  },
  {
    id: 'kfs_kafr_matboul',
    name: 'قرية كفر متبول',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.038,
    lng: 30.975,
    keywords: ['كفر متبول'],
    source: 'local',
  },
  {
    id: 'kfs_taifa',
    name: 'قرية الطايفة',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.178,
    lng: 31.012,
    keywords: ['الطايفه'],
    source: 'local',
  },
  {
    id: 'kfs_kafr_taifa',
    name: 'قرية كفر الطايفة',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.183,
    lng: 31.019,
    keywords: ['كفر الطايفه'],
    source: 'local',
  },
  {
    id: 'kfs_minyat_miseer',
    name: 'قرية منية مسير',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.055,
    lng: 31.004,
    keywords: ['منيه مسير'],
    source: 'local',
  },
  {
    id: 'kfs_kafr_manshy_bahary',
    name: 'قرية كفر المنشى البحري',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.196,
    lng: 31.038,
    keywords: ['كفر المنشي البحري', 'كفر المنشى البحرى'],
    source: 'local',
  },
  {
    id: 'kfs_heleis',
    name: 'قرية حليس',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.132,
    lng: 31.022,
    keywords: ['حليس'],
    source: 'local',
  },
  {
    id: 'kfs_bakhaneis',
    name: 'قرية البخانيس',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.143,
    lng: 31.031,
    keywords: ['البخانيس'],
    source: 'local',
  },
  {
    id: 'kfs_hamraa',
    name: 'قرية الحمراء',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.169,
    lng: 31.061,
    keywords: ['الحمرا', 'الحمراء'],
    source: 'local',
  },
  {
    id: 'kfs_zorfa_shenawy',
    name: 'قرية زرفة الشناوي',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.181,
    lng: 31.055,
    keywords: ['زرفه الشناوى', 'زرفة الشناوي'],
    source: 'local',
  },
  {
    id: 'kfs_shawadfy_laqany',
    name: 'قرية الشوادفي اللقاني',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.185,
    lng: 31.064,
    keywords: ['الشوادفى اللقانى', 'الشوادفي اللقاني'],
    source: 'local',
  },
  {
    id: 'kfs_abadia_rawda',
    name: 'قرية أبعادية الروضة',
    subtitle: 'مركز كفر الشيخ',
    centerId: 'kfs_city',
    centerName: 'كفر الشيخ',
    category: 'village',
    lat: 31.152,
    lng: 30.896,
    keywords: ['ابعاديه الروضه', 'أبعادية الروضة'],
    source: 'local',
  },

  // === قرى إضافية في دسوق ===
  {
    id: 'desouk_mahalet_abu_ali',
    name: 'قرية محلة أبو علي',
    subtitle: 'مركز دسوق',
    centerId: 'desouk',
    centerName: 'دسوق',
    category: 'village',
    lat: 31.115,
    lng: 30.635,
    keywords: ['محله ابو على', 'محلة أبو علي'],
    source: 'local',
  },
  {
    id: 'desouk_gamagmoun',
    name: 'قرية جماجمون',
    subtitle: 'مركز دسوق',
    centerId: 'desouk',
    centerName: 'دسوق',
    category: 'village',
    lat: 31.148,
    lng: 30.688,
    keywords: ['جماجمون'],
    source: 'local',
  },
  {
    id: 'desouk_keniset_saradosy',
    name: 'قرية كنيسة السرادوسي',
    subtitle: 'مركز دسوق',
    centerId: 'desouk',
    centerName: 'دسوق',
    category: 'village',
    lat: 31.153,
    lng: 30.674,
    keywords: ['كنيسه السرادوسى', 'كنيسة السرادوسي'],
    source: 'local',
  },
  {
    id: 'desouk_abiouka',
    name: 'قرية أبيوقا',
    subtitle: 'مركز دسوق',
    centerId: 'desouk',
    centerName: 'دسوق',
    category: 'village',
    lat: 31.096,
    lng: 30.668,
    keywords: ['ابيوقا'],
    source: 'local',
  },
  {
    id: 'desouk_safia',
    name: 'قرية الصافية',
    subtitle: 'مركز دسوق',
    centerId: 'desouk',
    centerName: 'دسوق',
    category: 'village',
    lat: 31.144,
    lng: 30.712,
    keywords: ['الصافيه'],
    source: 'local',
  },
  {
    id: 'desouk_agouzein',
    name: 'قرية العجوزين',
    subtitle: 'مركز دسوق',
    centerId: 'desouk',
    centerName: 'دسوق',
    category: 'village',
    lat: 31.164,
    lng: 30.752,
    keywords: ['العجوزين'],
    source: 'local',
  },
  {
    id: 'desouk_shoun',
    name: 'قرية الشون',
    subtitle: 'مركز دسوق',
    centerId: 'desouk',
    centerName: 'دسوق',
    category: 'village',
    lat: 31.124,
    lng: 30.692,
    keywords: ['الشون'],
    source: 'local',
  },
  {
    id: 'desouk_shabas_melh',
    name: 'قرية شباس الملح',
    subtitle: 'مركز دسوق',
    centerId: 'desouk',
    centerName: 'دسوق',
    category: 'village',
    lat: 31.085,
    lng: 30.728,
    keywords: ['شباس الملح'],
    source: 'local',
  },
  {
    id: 'desouk_mahalet_malek',
    name: 'قرية محلة مالك',
    subtitle: 'مركز دسوق',
    centerId: 'desouk',
    centerName: 'دسوق',
    category: 'village',
    lat: 31.098,
    lng: 30.628,
    keywords: ['محله مالك'],
    source: 'local',
  },
  {
    id: 'desouk_demro_sulaiman',
    name: 'قرية دمرو سليمان',
    subtitle: 'مركز دسوق',
    centerId: 'desouk',
    centerName: 'دسوق',
    category: 'village',
    lat: 31.184,
    lng: 30.678,
    keywords: ['دمرو سليمان'],
    source: 'local',
  },
  {
    id: 'desouk_damanaka',
    name: 'قرية دمنكة',
    subtitle: 'مركز دسوق',
    centerId: 'desouk',
    centerName: 'دسوق',
    category: 'village',
    lat: 31.174,
    lng: 30.648,
    keywords: ['دمنكه'],
    source: 'local',
  },
  {
    id: 'desouk_ibtu',
    name: 'قرية إبطو',
    subtitle: 'مركز دسوق',
    centerId: 'desouk',
    centerName: 'دسوق',
    category: 'village',
    lat: 31.188,
    lng: 30.635,
    keywords: ['ابطو', 'إبطو'],
    source: 'local',
  },

  // === بلطيم والبرلس ===
  {
    id: 'baltim_lake_burullus',
    name: 'بحيرة البرلس',
    subtitle: 'مركز بلطيم والبرلس',
    centerId: 'baltim',
    centerName: 'بلطيم',
    category: 'landmark',
    lat: 31.485,
    lng: 30.875,
    keywords: ['بحيره البرلس'],
    source: 'local',
  },
  {
    id: 'baltim_protectorate',
    name: 'محمية البرلس',
    subtitle: 'مركز بلطيم والبرلس',
    centerId: 'baltim',
    centerName: 'بلطيم',
    category: 'landmark',
    lat: 31.525,
    lng: 30.945,
    keywords: ['محميه البرلس'],
    source: 'local',
  },

  // === قرى إضافية في بيلا ===
  {
    id: 'biela_alamia',
    name: 'قرية العلامية',
    subtitle: 'مركز بيلا',
    centerId: 'biela',
    centerName: 'بيلا',
    category: 'village',
    lat: 31.192,
    lng: 31.185,
    keywords: ['العلاميه'],
    source: 'local',
  },
  {
    id: 'biela_kom_hagna',
    name: 'قرية كوم الحجنة',
    subtitle: 'مركز بيلا',
    centerId: 'biela',
    centerName: 'بيلا',
    category: 'village',
    lat: 31.148,
    lng: 31.235,
    keywords: ['كوم الحجنه'],
    source: 'local',
  },
  {
    id: 'biela_kafr_garayda',
    name: 'قرية كفر الجرايدة',
    subtitle: 'مركز بيلا',
    centerId: 'biela',
    centerName: 'بيلا',
    category: 'village',
    lat: 31.112,
    lng: 31.212,
    keywords: ['كفر الجرايده'],
    source: 'local',
  },
  {
    id: 'biela_kafr_agamy',
    name: 'قرية كفر العجمي',
    subtitle: 'مركز بيلا',
    centerId: 'biela',
    centerName: 'بيلا',
    category: 'village',
    lat: 31.195,
    lng: 31.242,
    keywords: ['كفر العجمى', 'كفر العجمي'],
    source: 'local',
  },

  // === قرى إضافية في سيدي سالم ===
  {
    id: 'sidi_salem_kom',
    name: 'قرية كوم سيدي سالم',
    subtitle: 'مركز سيدي سالم',
    centerId: 'sidi_salem',
    centerName: 'سيدي سالم',
    category: 'village',
    lat: 31.281,
    lng: 30.798,
    keywords: ['كوم سيدى سالم', 'كوم سيدي سالم'],
    source: 'local',
  },
  {
    id: 'sidi_salem_tida',
    name: 'قرية تيدة',
    subtitle: 'مركز سيدي سالم',
    centerId: 'sidi_salem',
    centerName: 'سيدي سالم',
    category: 'village',
    lat: 31.326,
    lng: 30.822,
    keywords: ['تيده', 'تيدة'],
    source: 'local',
  },

  // === قرى إضافية في قلين ===
  {
    id: 'qellin_manshalin',
    name: 'قرية المنشلين',
    subtitle: 'مركز قلين',
    centerId: 'qellin',
    centerName: 'قلين',
    category: 'village',
    lat: 31.028,
    lng: 30.838,
    keywords: ['المنشلين'],
    source: 'local',
  },
  {
    id: 'qellin_tawila_nashart',
    name: 'قرية طويلة نشرت',
    subtitle: 'مركز قلين',
    centerId: 'qellin',
    centerName: 'قلين',
    category: 'village',
    lat: 31.072,
    lng: 30.795,
    keywords: ['طويله نشرت'],
    source: 'local',
  },
  {
    id: 'qellin_bakatoush',
    name: 'قرية البكاتوش',
    subtitle: 'مركز قلين',
    centerId: 'qellin',
    centerName: 'قلين',
    category: 'village',
    lat: 31.044,
    lng: 30.808,
    keywords: ['البكاتوش'],
    source: 'local',
  },

  // === قرى إضافية في فوه ===
  {
    id: 'fouah_minyat_ashraf',
    name: 'قرية منية الأشراف',
    subtitle: 'مركز فوه',
    centerId: 'fouah',
    centerName: 'فوه',
    category: 'village',
    lat: 31.214,
    lng: 30.562,
    keywords: ['منيه الاشراف', 'منشية الأشراف'],
    source: 'local',
  },
  {
    id: 'fouah_shamshira',
    name: 'قرية شمشيرة',
    subtitle: 'مركز فوه',
    centerId: 'fouah',
    centerName: 'فوه',
    category: 'village',
    lat: 31.182,
    lng: 30.538,
    keywords: ['شمشيره'],
    source: 'local',
  },
  {
    id: 'fouah_salmia',
    name: 'قرية السالمية',
    subtitle: 'مركز فوه',
    centerId: 'fouah',
    centerName: 'فوه',
    category: 'village',
    lat: 31.191,
    lng: 30.564,
    keywords: ['السالميه'],
    source: 'local',
  },
  {
    id: 'fouah_futouh',
    name: 'قرية الفتوح',
    subtitle: 'مركز فوه',
    centerId: 'fouah',
    centerName: 'فوه',
    category: 'village',
    lat: 31.174,
    lng: 30.555,
    keywords: ['الفتوح'],
    source: 'local',
  },
  {
    id: 'fouah_abu_deraz',
    name: 'قرية أبو دراز',
    subtitle: 'مركز فوه',
    centerId: 'fouah',
    centerName: 'فوه',
    category: 'village',
    lat: 31.221,
    lng: 30.542,
    keywords: ['ابو دراز'],
    source: 'local',
  },
  {
    id: 'fouah_mansha',
    name: 'قرية المنشة',
    subtitle: 'مركز فوه',
    centerId: 'fouah',
    centerName: 'فوه',
    category: 'village',
    lat: 31.196,
    lng: 30.571,
    keywords: ['المنشه'],
    source: 'local',
  },
  {
    id: 'fouah_orban',
    name: 'قرية عربان',
    subtitle: 'مركز فوه',
    centerId: 'fouah',
    centerName: 'فوه',
    category: 'village',
    lat: 31.208,
    lng: 30.588,
    keywords: ['عربان'],
    source: 'local',
  },

  // === قرى إضافية في الرياض ===
  {
    id: 'riyadh_baqloula',
    name: 'قرية بقلولة',
    subtitle: 'مركز الرياض',
    centerId: 'riyadh',
    centerName: 'الرياض',
    category: 'village',
    lat: 31.248,
    lng: 30.922,
    keywords: ['بقلوله'],
    source: 'local',
  },
  {
    id: 'riyadh_hasfa',
    name: 'قرية الحصفة',
    subtitle: 'مركز الرياض',
    centerId: 'riyadh',
    centerName: 'الرياض',
    category: 'village',
    lat: 31.274,
    lng: 30.905,
    keywords: ['الحصفه'],
    source: 'local',
  },
  {
    id: 'riyadh_abu_mostafa',
    name: 'قرية أبو مصطفى',
    subtitle: 'مركز الرياض',
    centerId: 'riyadh',
    centerName: 'الرياض',
    category: 'village',
    lat: 31.288,
    lng: 30.964,
    keywords: ['ابو مصطفي', 'أبو مصطفى'],
    source: 'local',
  },
  {
    id: 'riyadh_mothallath',
    name: 'قرية المثلث',
    subtitle: 'مركز الرياض',
    centerId: 'riyadh',
    centerName: 'الرياض',
    category: 'village',
    lat: 31.318,
    lng: 30.954,
    keywords: ['المثلث'],
    source: 'local',
  },
  {
    id: 'riyadh_raghama',
    name: 'قرية الرغامة',
    subtitle: 'مركز الرياض',
    centerId: 'riyadh',
    centerName: 'الرياض',
    category: 'village',
    lat: 31.331,
    lng: 30.912,
    keywords: ['الرغامه'],
    source: 'local',
  },
  {
    id: 'riyadh_farag_kobra',
    name: 'قرية فرج الكبرى',
    subtitle: 'مركز الرياض',
    centerId: 'riyadh',
    centerName: 'الرياض',
    category: 'village',
    lat: 31.309,
    lng: 30.924,
    keywords: ['فرج الكبري'],
    source: 'local',
  },
  {
    id: 'riyadh_barya',
    name: 'قرية البرية',
    subtitle: 'مركز الرياض',
    centerId: 'riyadh',
    centerName: 'الرياض',
    category: 'village',
    lat: 31.258,
    lng: 30.908,
    keywords: ['البريه'],
    source: 'local',
  },
  {
    id: 'riyadh_om_sen',
    name: 'قرية أم سن الكبرى',
    subtitle: 'مركز الرياض',
    centerId: 'riyadh',
    centerName: 'الرياض',
    category: 'village',
    lat: 31.338,
    lng: 30.946,
    keywords: ['ام سن الكبري'],
    source: 'local',
  },
  {
    id: 'riyadh_bashayer',
    name: 'قرية البشائر',
    subtitle: 'مركز الرياض',
    centerId: 'riyadh',
    centerName: 'الرياض',
    category: 'village',
    lat: 31.352,
    lng: 30.968,
    keywords: ['البشاير', 'البشائر'],
    source: 'local',
  },
  {
    id: 'riyadh_dabaa',
    name: 'قرية الضبعة',
    subtitle: 'مركز الرياض',
    centerId: 'riyadh',
    centerName: 'الرياض',
    category: 'village',
    lat: 31.269,
    lng: 30.971,
    keywords: ['الضبعه'],
    source: 'local',
  },
  {
    id: 'riyadh_abu_raya',
    name: 'قرية أبو ريا',
    subtitle: 'مركز الرياض',
    centerId: 'riyadh',
    centerName: 'الرياض',
    category: 'village',
    lat: 31.244,
    lng: 30.978,
    keywords: ['ابو ريا'],
    source: 'local',
  },
  {
    id: 'riyadh_manshaat_salama',
    name: 'قرية منشأة سلامة',
    subtitle: 'مركز الرياض',
    centerId: 'riyadh',
    centerName: 'الرياض',
    category: 'village',
    lat: 31.292,
    lng: 30.898,
    keywords: ['منشاه سلامه'],
    source: 'local',
  },
  {
    id: 'riyadh_omdan',
    name: 'قرية العمدان',
    subtitle: 'مركز الرياض',
    centerId: 'riyadh',
    centerName: 'الرياض',
    category: 'village',
    lat: 31.314,
    lng: 30.982,
    keywords: ['العمدان'],
    source: 'local',
  },
  {
    id: 'riyadh_wazaria',
    name: 'قرية الوزارية',
    subtitle: 'مركز الرياض',
    centerId: 'riyadh',
    centerName: 'الرياض',
    category: 'village',
    lat: 31.281,
    lng: 31.008,
    keywords: ['الوزاريه'],
    source: 'local',
  },
  {
    id: 'riyadh_aqoula',
    name: 'قرية العاقولة',
    subtitle: 'مركز الرياض',
    centerId: 'riyadh',
    centerName: 'الرياض',
    category: 'village',
    lat: 31.326,
    lng: 31.014,
    keywords: ['العاقوله'],
    source: 'local',
  },
];

export interface KfsVillageJsonEntry {
  id: string;
  name_ar: string;
  center_id: string;
  center_ar: string;
  lat: number;
  lng: number;
}

export const KFS_VILLAGES_CATALOG: KfsVillageJsonEntry[] = KFS_PLACES_DATASET.map((p) => ({
  id: p.id,
  name_ar: p.name,
  center_id: p.centerId === 'sidi_ghazi' ? 'kfs_city' : p.centerId,
  center_ar: p.centerName,
  lat: p.lat,
  lng: p.lng,
}));

export const KFS_CENTER_FILTER_TABS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'kfs_city', label: 'كفر الشيخ' },
  { id: 'desouk', label: 'دسوق' },
  { id: 'hamoul', label: 'الحامول' },
  { id: 'baltim', label: 'بلطيم والبرلس' },
  { id: 'biela', label: 'بيلا' },
  { id: 'sidi_salem', label: 'سيدي سالم' },
  { id: 'qellin', label: 'قلين' },
  { id: 'fouah', label: 'فوه' },
  { id: 'metobas', label: 'مطوبس' },
  { id: 'riyadh', label: 'الرياض' },
];

/**
 * Normalizes Arabic text for fuzzy matching (أ/إ/آ -> ا, ة -> ه, ى -> ي, diacritics stripped)
 */
export function normalizeArabicText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^\u0621-\u064Aa-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshteinBounded(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[b.length];
}

export function searchLocalKfsPlaces(
  query: string,
  limit = 8,
  centerIdFilter?: string
): KfsPlaceSuggestion[] {
  const pool =
    centerIdFilter && centerIdFilter !== 'all'
      ? KFS_PLACES_DATASET.filter((item) => {
          const cid = item.centerId === 'sidi_ghazi' ? 'kfs_city' : item.centerId;
          return cid === centerIdFilter;
        })
      : KFS_PLACES_DATASET;

  const normQuery = normalizeArabicText(query);
  if (!normQuery) {
    return pool.slice(0, limit);
  }

  const queryTokens = normQuery.split(' ').filter(Boolean);
  const scored: { item: KfsPlaceSuggestion; score: number }[] = [];

  for (const item of pool) {
    const haystack = normalizeArabicText(
      [item.name, item.subtitle, item.centerName, ...item.keywords].join(' ')
    );
    const normName = normalizeArabicText(item.name);

    let score = 0;
    if (normName === normQuery) {
      score += 120;
    } else if (normName.startsWith(normQuery)) {
      score += 90;
    } else if (normName.includes(normQuery)) {
      score += 70;
    } else if (haystack.includes(normQuery)) {
      score += 55;
    } else {
      const hayWords = haystack.split(' ');
      let matchedTokens = 0;
      for (const qt of queryTokens) {
        if (haystack.includes(qt)) {
          matchedTokens += 1;
          score += 22;
        } else if (qt.length >= 3) {
          const near = hayWords.some(
            (hw) => hw.length >= 3 && levenshteinBounded(qt, hw) <= 1
          );
          if (near) {
            matchedTokens += 1;
            score += 12;
          }
        }
      }
      if (matchedTokens === 0 || matchedTokens < Math.ceil(queryTokens.length * 0.6)) {
        score = 0;
      }
    }

    if (score > 0) {
      scored.push({ item, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.item);
}

export function findNearestKfsCenterId(lat: number, lng: number): string {
  let bestId = KFS_CENTERS[0].id;
  let bestDist = Infinity;
  for (const c of KFS_CENTERS) {
    const dLat = c.lat - lat;
    const dLng = c.lng - lng;
    const distSq = dLat * dLat + dLng * dLng;
    if (distSq < bestDist) {
      bestDist = distSq;
      bestId = c.id;
    }
  }
  return bestId;
}

export function findNearestLocalPlace(
  lat: number,
  lng: number
): { place: KfsPlaceSuggestion; distanceKm: number } {
  let best = KFS_PLACES_DATASET[0];
  let bestKm = Infinity;
  for (const p of KFS_PLACES_DATASET) {
    const km = haversineKm(lat, lng, p.lat, p.lng);
    if (km < bestKm) {
      bestKm = km;
      best = p;
    }
  }
  return { place: best, distanceKm: bestKm };
}

export function isWithinKafrElSheikh(lat: number, lng: number): boolean {
  return (
    lat >= KFS_BOUNDS.latMin - 0.08 &&
    lat <= KFS_BOUNDS.latMax + 0.08 &&
    lng >= KFS_BOUNDS.lngMin - 0.08 &&
    lng <= KFS_BOUNDS.lngMax + 0.08
  );
}

const PLUS_CODE_REGEX = /\b[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,4}\b/gi;
const COORD_TEXT_REGEX = /^\s*-?\d{1,3}\.\d+\s*[,،]\s*-?\d{1,3}\.\d+\s*$/;
const POSTAL_CODE_REGEX = /\b\d{5}\b/g;
const ADMIN_BOILERPLATE_REGEX =
  /\b(محافظة\s+كفر\s+الشيخ|محافظه\s+كفر\s+الشيخ|كفر\s+الشيخ\s+الإدارية|جمهورية\s+مصر\s+العربية|مصر|egypt|kafr\s+el[\s-]*sheikh|governorate)\b/gi;
const SECTOR_NOISE_REGEX =
  /\b(قطاع\s+(?:رقم\s*)?[\u0621-\u064A0-9]+|القطاع\s+(?:الأول|الثاني|الثالث|الرابع|\d+)|قسم\s+(?:أول|ثان|اول|ثاني|\d+))\b/gi;

function hasArabicLetters(raw?: string | null): boolean {
  return Boolean(raw && /[\u0600-\u06FF]/.test(raw));
}

function stripLatinSegments(raw: string): string {
  return raw
    .replace(/\([^)]*[A-Za-z][^)]*\)/g, '')
    .replace(/[A-Za-z][A-Za-z0-9\s.,'/-]*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function abbreviateStreetPrefix(raw: string): string {
  return raw
    .replace(/(^|\s)شارع\.?\s+/g, '$1ش ')
    .replace(/^ش\.\s*/g, 'ش ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function sanitizeGeoPart(raw?: string | null, abbreviateStreet = false): string {
  if (!raw) return '';
  let cleaned = raw
    .replace(PLUS_CODE_REGEX, '')
    .replace(POSTAL_CODE_REGEX, '')
    .replace(SECTOR_NOISE_REGEX, '')
    .replace(ADMIN_BOILERPLATE_REGEX, '')
    .replace(/\bunnamed\s*road\b/gi, '')
    .replace(/طريق غير مسمى|شارع غير مسمى/g, '');

  cleaned = stripLatinSegments(cleaned)
    .replace(/^[\s،,\-·./\\()]+|[\s،,\-·./\\()]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (abbreviateStreet) {
    cleaned = abbreviateStreetPrefix(cleaned);
  }
  return cleaned;
}

function isCleanArabicGeoLabel(raw?: string | null): boolean {
  const cleaned = sanitizeGeoPart(raw);
  if (cleaned.length < 2) return false;
  if (!hasArabicLetters(cleaned)) return false;
  if (/[A-Za-z]/.test(cleaned)) return false;
  if (COORD_TEXT_REGEX.test(cleaned)) return false;
  if (/^\d+$/.test(cleaned)) return false;
  if (/^(محافظة|دولة|مصر|كفر الشيخ الإدارية)$/i.test(cleaned)) return false;
  return true;
}

function formatCenterDisplayName(centerName: string): string {
  return centerName
    .replace(' (العاصمة)', '')
    .replace(/^مدينة\s+/, '')
    .trim();
}

function formatMarkazLabel(centerName: string): string {
  const clean = formatCenterDisplayName(centerName)
    .replace(/^مركز\s+/, '')
    .trim();
  if (!clean) return '';
  return `مركز ${clean}`;
}

function isRandomSubHamlet(raw?: string | null): boolean {
  const cleaned = sanitizeGeoPart(raw);
  if (!cleaned) return false;
  return /^(عزبة|عزبه|نجع|كوم\s+عزبة|منشية\s+عزبة)\b/i.test(cleaned);
}

function formatConciseSearchSubtitle(
  placeName: string,
  localityRaw?: string,
  countyRaw?: string,
  fallbackCenterName?: string
): string {
  const normPlace = normalizeArabicText(placeName);
  const parts: string[] = [];
  const pushPart = (val?: string | null) => {
    const clean = sanitizeGeoPart(val);
    if (!isCleanArabicGeoLabel(clean)) return;
    if (/^(كفر الشيخ|محافظة كفر الشيخ|مصر)$/i.test(clean) && normPlace.includes('كفر الشيخ')) {
      return;
    }
    const normClean = normalizeArabicText(clean);
    if (normClean === normPlace) return;
    if (parts.some((p) => normalizeArabicText(p) === normClean)) return;
    parts.push(clean);
  };

  if (localityRaw && !isRandomSubHamlet(localityRaw)) {
    pushPart(localityRaw);
  }
  if (countyRaw) {
    const matchedCenter = detectMentionedKfsCenter(countyRaw);
    pushPart(matchedCenter ? formatMarkazLabel(matchedCenter.name) : countyRaw);
  }
  if (parts.length === 0 && fallbackCenterName) {
    pushPart(formatMarkazLabel(fallbackCenterName));
  }

  return parts.slice(0, 2).join(' · ') || 'كفر الشيخ';
}

/**
 * Live OSM Nominatim Search restricted geographically to Kafr El Sheikh Governorate
 * (accept-language=ar, countrycodes=eg, bounded=1, viewbox) merged with local villages/landmarks.
 */
export async function searchFreeLiveKfsPlaces(
  query: string,
  signal?: AbortSignal,
  centerIdFilter?: string
): Promise<KfsPlaceSuggestion[]> {
  const localHits = searchLocalKfsPlaces(query, 8, centerIdFilter);
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return localHits;
  }

  try {
    // Nominatim viewbox: left(lngMin),top(latMax),right(lngMax),bottom(latMin)
    const viewbox = `${KFS_BOUNDS.lngMin},${KFS_BOUNDS.latMax},${KFS_BOUNDS.lngMax},${KFS_BOUNDS.latMin}`;
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&accept-language=ar&addressdetails=1&countrycodes=eg&bounded=1&viewbox=${encodeURIComponent(
      viewbox
    )}&limit=8&q=${encodeURIComponent(trimmed)}`;

    const res = await fetch(url, {
      signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return localHits;

    const json = (await res.json()) as Array<{
      place_id?: number | string;
      osm_id?: number | string;
      lat?: string;
      lon?: string;
      name?: string;
      display_name?: string;
      address?: {
        amenity?: string;
        shop?: string;
        building?: string;
        road?: string;
        pedestrian?: string;
        residential?: string;
        neighbourhood?: string;
        suburb?: string;
        quarter?: string;
        village?: string;
        town?: string;
        city?: string;
        county?: string;
        state_district?: string;
      };
    }>;

    const nominatimHits: KfsPlaceSuggestion[] = [];
    for (const item of json || []) {
      const lat = Number(item.lat);
      const lng = Number(item.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      if (!isWithinKafrElSheikh(lat, lng)) continue;

      const addr = item.address || {};
      const primaryCandidate =
        item.name ||
        addr.amenity ||
        addr.shop ||
        addr.building ||
        addr.road ||
        addr.neighbourhood ||
        addr.pedestrian ||
        addr.residential ||
        addr.suburb ||
        addr.village ||
        addr.town ||
        addr.city ||
        item.display_name?.split(',')[0]?.split('،')[0];

      const cleanTitle = sanitizeGeoPart(primaryCandidate, true);
      if (!isCleanArabicGeoLabel(cleanTitle)) continue;

      const centerId = findNearestKfsCenterId(lat, lng);
      if (
        centerIdFilter &&
        centerIdFilter !== 'all' &&
        (centerId === 'sidi_ghazi' ? 'kfs_city' : centerId) !== centerIdFilter
      ) {
        continue;
      }

      const center = getCenterById(centerId);
      const localityCandidate = addr.village || addr.town || addr.city || addr.suburb;
      const countyCandidate = addr.county || addr.state_district;
      const subtitle = formatConciseSearchSubtitle(
        cleanTitle,
        localityCandidate,
        countyCandidate,
        center.name
      );

      nominatimHits.push({
        id: `nom_search_${item.place_id || item.osm_id || `${lat.toFixed(4)}_${lng.toFixed(4)}`}`,
        name: cleanTitle,
        subtitle,
        centerId,
        centerName: center.name,
        category: 'osm',
        lat,
        lng,
        keywords: [cleanTitle, subtitle, center.name],
        source: 'nominatim',
      });
    }

    const seenNames = new Set(localHits.map((h) => normalizeArabicText(h.name)));
    const merged = [...localHits];
    for (const hit of nominatimHits) {
      const n = normalizeArabicText(hit.name);
      if (!seenNames.has(n)) {
        seenNames.add(n);
        merged.push(hit);
      }
    }
    return merged.slice(0, 12);
  } catch {
    return localHits;
  }
}

/**
 * Synchronous instant Kafr El Sheikh local place builder for immediate pin/input feedback
 * while live Nominatim reverse geocoding resolves exact street details.
 * Emits a concise Arabic-only locality name without administrative boilerplate.
 */
export function buildImmediateLocalPlace(
  lat: number,
  lng: number,
  mode: 'gps' | 'pin' = 'gps'
): KfsPlaceSuggestion {
  const withinKfs = isWithinKafrElSheikh(lat, lng);
  const nearestCenterId = findNearestKfsCenterId(lat, lng);
  const nearestCenter = getCenterById(nearestCenterId);
  const { place: nearestLocal, distanceKm } = findNearestLocalPlace(lat, lng);

  const centerShortName = formatCenterDisplayName(nearestCenter.name);
  const cleanLocalShort = sanitizeGeoPart(
    nearestLocal.name.replace(/\s*\(.*?\)\s*/g, '').replace(/^قرية\s+/, '').trim()
  );

  let cleanName = '';
  let cleanSubtitle = '';
  if (withinKfs) {
    cleanName = distanceKm <= 4.0 && cleanLocalShort ? cleanLocalShort : centerShortName;
    cleanSubtitle = mode === 'gps' ? 'موقعك الحالي' : 'محدد على الخريطة';
  } else {
    cleanName = mode === 'gps' ? 'موقعك الحالي' : 'موقع محدد على الخريطة';
    cleanSubtitle = mode === 'gps' ? 'موقعك الحالي' : 'محدد على الخريطة';
  }

  return {
    id: `${mode}_fast_${lat.toFixed(5)}_${lng.toFixed(5)}`,
    name: cleanName,
    subtitle: cleanSubtitle,
    centerId: nearestLocal.centerId || nearestCenterId,
    centerName: nearestLocal.centerName || nearestCenter.name,
    category: mode === 'pin' ? 'pin' : nearestLocal.category,
    lat,
    lng,
    keywords: [cleanLocalShort, centerShortName].filter(Boolean),
    source: mode === 'pin' ? 'pin' : 'local',
  };
}

/**
 * Live OSM Nominatim Reverse Geocoding (accept-language=ar&zoom=18&addressdetails=1)
 * cross-checked with the Kafr El-Sheikh local dataset.
 * Rules:
 *   1) Priority for street (`road`) ONLY: abbreviates "شارع" -> "ش" (e.g. "ش المستقبل", "ش علي بن أبي طالب")
 *      with zero hamlet/quarter/neighbourhood/suburb/village/city prefix or suffix.
 *   2) Fallback ONLY when no valid `road` is available: main city/town/village
 *      (e.g. "كفر الشيخ", "الحامول", "حامول العرب") without any ezba/hamlet or admin details.
 */
export async function reverseGeocodeKfs(
  lat: number,
  lng: number,
  mode: 'gps' | 'pin' = 'gps'
): Promise<KfsPlaceSuggestion> {
  const withinKfs = isWithinKafrElSheikh(lat, lng);
  const nearestCenterId = findNearestKfsCenterId(lat, lng);
  const nearestCenter = getCenterById(nearestCenterId);
  const { place: nearestLocal, distanceKm } = findNearestLocalPlace(lat, lng);

  const centerShortName = formatCenterDisplayName(nearestCenter.name);
  const cleanLocalShort = sanitizeGeoPart(
    nearestLocal.name.replace(/\s*\(.*?\)\s*/g, '').replace(/^قرية\s+/, '').trim()
  );
  const modeSubtitle = mode === 'gps' ? 'موقعك الحالي' : 'محدد على الخريطة';

  const localFallback = buildImmediateLocalPlace(lat, lng, mode);

  const buildStreetOrLocalityLabel = (
    roadRaw?: string,
    mainLocalityRaw?: string
  ): string | null => {
    // 1. Priority: Road ONLY (abbreviated "شارع" -> "ش"), ignoring all hamlets/suburbs/localities
    const firstRoadSegment = roadRaw?.split(',')[0]?.split('،')[0];
    const cleanRoad = sanitizeGeoPart(firstRoadSegment, true);
    const isSubLocalityRoad = /^(عزبة|عزبه|نجع|كفر)\b/i.test(cleanRoad);
    if (
      isCleanArabicGeoLabel(cleanRoad) &&
      !isSubLocalityRoad &&
      !/^(محافظة كفر الشيخ|كفر الشيخ الإدارية|مصر)$/i.test(cleanRoad)
    ) {
      return cleanRoad;
    }

    // 2. Fallback ONLY when no valid `road`: main city / town / village (no hamlet/ezba/suburb)
    const cleanLocality = sanitizeGeoPart(mainLocalityRaw)
      .replace(/^قرية\s+/, '')
      .replace(/^مدينة\s+/, '')
      .trim();

    if (
      isCleanArabicGeoLabel(cleanLocality) &&
      !isRandomSubHamlet(cleanLocality) &&
      !/^(محافظة كفر الشيخ|كفر الشيخ الإدارية|مصر)$/i.test(cleanLocality)
    ) {
      return cleanLocality;
    }

    if (withinKfs) {
      if (distanceKm <= 4.0 && cleanLocalShort && !isRandomSubHamlet(cleanLocalShort)) {
        return cleanLocalShort;
      }
      return centerShortName;
    }

    return null;
  };

  // Primary: OSM Nominatim reverse geocoding strictly in Arabic
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 4500) : null;
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=ar&zoom=18&addressdetails=1&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lng)}`;
    const res = await fetch(url, {
      signal: controller?.signal,
      headers: { Accept: 'application/json' },
    });
    if (timer) clearTimeout(timer);

    if (res.ok) {
      const data = (await res.json()) as {
        name?: string;
        address?: {
          road?: string;
          pedestrian?: string;
          residential?: string;
          neighbourhood?: string;
          suburb?: string;
          quarter?: string;
          village?: string;
          hamlet?: string;
          town?: string;
          city_district?: string;
          city?: string;
        };
      };
      const addr = data.address || {};

      // Explicitly ignore hamlet, quarter, neighbourhood, suburb
      const mainLocalityCandidate = [addr.village, addr.town, addr.city].find((candidate) => {
        const clean = sanitizeGeoPart(candidate)
          .replace(/^قرية\s+/, '')
          .replace(/^مدينة\s+/, '')
          .trim();
        return (
          isCleanArabicGeoLabel(clean) &&
          !isRandomSubHamlet(clean) &&
          !/^(محافظة كفر الشيخ|كفر الشيخ الإدارية|مصر)$/i.test(clean)
        );
      });

      const nomName = buildStreetOrLocalityLabel(addr.road, mainLocalityCandidate);

      if (nomName) {
        return {
          id: `${mode}_nom_${lat.toFixed(5)}_${lng.toFixed(5)}`,
          name: nomName,
          subtitle: modeSubtitle,
          centerId: nearestLocal.centerId || nearestCenterId,
          centerName: nearestLocal.centerName || nearestCenter.name,
          category: mode === 'pin' ? 'pin' : 'osm',
          lat,
          lng,
          keywords: [nomName, cleanLocalShort, centerShortName].filter(Boolean),
          source: mode === 'pin' ? 'pin' : 'nominatim',
        };
      }
    }
  } catch {
    // Fall through to clean Arabic KFS local dataset
  }

  return localFallback;
}

/**
 * Detects if user-entered text explicitly mentions any Kafr El-Sheikh center/city.
 */
export function detectMentionedKfsCenter(rawText: string) {
  const norm = normalizeArabicText(rawText);
  if (!norm) return null;

  const aliases: Array<{ tokens: string[]; centerId: string }> = [
    { tokens: ['الحامول', 'حامول'], centerId: 'hamoul' },
    { tokens: ['دسوق'], centerId: 'desouk' },
    { tokens: ['بلطيم', 'البرلس'], centerId: 'baltim' },
    { tokens: ['بيلا'], centerId: 'biela' },
    { tokens: ['سيدي سالم', 'سيدى سالم'], centerId: 'sidi_salem' },
    { tokens: ['قلين'], centerId: 'qellin' },
    { tokens: ['فوه', 'فوة'], centerId: 'fouah' },
    { tokens: ['مطوبس'], centerId: 'metobas' },
    { tokens: ['الرياض'], centerId: 'riyadh' },
    { tokens: ['سيدي غازي', 'سيدى غازى'], centerId: 'sidi_ghazi' },
    { tokens: ['كفر الشيخ', 'سخا'], centerId: 'kfs_city' },
  ];

  for (const entry of aliases) {
    if (entry.tokens.some((t) => norm.includes(normalizeArabicText(t)))) {
      return getCenterById(entry.centerId);
    }
  }
  return null;
}

/**
 * Resolves any arbitrary user-typed location (e.g. "الحامول - حامول العرب" or "شارع الترعة")
 * into a valid KfsPlaceSuggestion so manual entry is NEVER blocked.
 */
export function resolveCustomTypedLocation(
  rawText: string,
  options?: {
    anchor?: { lat: number; lng: number; centerId?: string; centerName?: string } | null;
    liveResults?: KfsPlaceSuggestion[];
  }
): KfsPlaceSuggestion | null {
  const trimmed = rawText.trim();
  if (trimmed.length < 2) return null;

  const mentionedCenter = detectMentionedKfsCenter(trimmed);

  // 1. Try local Kafr El Sheikh dataset across full text and dash/comma-separated segments
  const segments = trimmed
    .split(/[-–—،,/]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  let matchedLocal: KfsPlaceSuggestion | null = null;
  for (const candidate of [...segments.slice().reverse(), trimmed]) {
    const hits = searchLocalKfsPlaces(candidate, 5);
    const scopedHits = mentionedCenter
      ? hits.filter((h) => h.centerId === mentionedCenter.id)
      : hits;

    if (scopedHits.length > 0) {
      const normCand = normalizeArabicText(candidate);
      const exactish = scopedHits.find((h) => {
        const normName = normalizeArabicText(h.name);
        return (
          normName.includes(normCand) ||
          normCand.includes(normName) ||
          h.keywords.some((kw) => normalizeArabicText(kw).includes(normCand))
        );
      });
      if (exactish) {
        matchedLocal = exactish;
        break;
      }
    }
  }

  // Prefer live geocoding match if it closely contains the typed text and no village hit
  const liveMatch =
    options?.liveResults?.find((item) => {
      const normItem = normalizeArabicText(item.name);
      const normRaw = normalizeArabicText(trimmed);
      return normItem.includes(normRaw) || normRaw.includes(normItem);
    }) || null;

  if (matchedLocal && (!mentionedCenter || matchedLocal.centerId === mentionedCenter.id)) {
    return {
      id: `custom_${matchedLocal.id}_${normalizeArabicText(trimmed).slice(0, 18)}`,
      name: trimmed,
      subtitle: `${matchedLocal.centerName} · تم التطابق مع (${matchedLocal.name})`,
      centerId: matchedLocal.centerId,
      centerName: matchedLocal.centerName,
      category: 'custom',
      lat: matchedLocal.lat,
      lng: matchedLocal.lng,
      keywords: [trimmed],
      source: 'custom',
      isCustomAddress: true,
    };
  }

  if (liveMatch) {
    return {
      id: `custom_${liveMatch.id}`,
      name: trimmed,
      subtitle: liveMatch.subtitle,
      centerId: liveMatch.centerId,
      centerName: liveMatch.centerName,
      category: 'custom',
      lat: liveMatch.lat,
      lng: liveMatch.lng,
      keywords: [trimmed],
      source: 'custom',
      isCustomAddress: true,
    };
  }

  if (mentionedCenter) {
    return {
      id: `custom_${mentionedCenter.id}_${normalizeArabicText(trimmed).slice(0, 18)}`,
      name: trimmed,
      subtitle: `${mentionedCenter.name} · عنوان محدد يدوياً`,
      centerId: mentionedCenter.id,
      centerName: mentionedCenter.name,
      category: 'custom',
      lat: mentionedCenter.lat,
      lng: mentionedCenter.lng,
      keywords: [trimmed],
      source: 'custom',
      isCustomAddress: true,
    };
  }

  const anchorLat = options?.anchor?.lat ?? KFS_DEFAULT_CENTER[0];
  const anchorLng = options?.anchor?.lng ?? KFS_DEFAULT_CENTER[1];
  const anchorCenterId = options?.anchor?.centerId ?? findNearestKfsCenterId(anchorLat, anchorLng);
  const anchorCenter = getCenterById(anchorCenterId);

  return {
    id: `custom_manual_${normalizeArabicText(trimmed).slice(0, 20)}`,
    name: trimmed,
    subtitle: `${anchorCenter.name} · عنوان يدوي (يمكن تحريك الدبوس للدقة)`,
    centerId: anchorCenter.id,
    centerName: anchorCenter.name,
    category: 'custom',
    lat: anchorLat,
    lng: anchorLng,
    keywords: [trimmed],
    source: 'custom',
    isCustomAddress: true,
  };
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Estimates road distance (km) & ETA (minutes) using Haversine * 1.25 road curvature factor.
 */
export function calculateKfsPlacesDistance(
  from: { lat: number; lng: number; id?: string },
  to: { lat: number; lng: number; id?: string }
): { distanceKm: number; estimatedMinutes: number } {
  const straightKm = haversineKm(from.lat, from.lng, to.lat, to.lng);
  if (straightKm < 0.15) {
    return { distanceKm: 1.5, estimatedMinutes: 6 };
  }

  const roadKm = Math.max(1.5, Math.round(straightKm * 1.25 * 10) / 10);
  const avgSpeedKmh = roadKm <= 6 ? 24 : 44;
  const estimatedMinutes = Math.max(6, Math.round((roadKm / avgSpeedKmh) * 60 + 3));

  return { distanceKm: roadKm, estimatedMinutes };
}

/**
 * Live OSRM Real Road Routing API with clean Haversine fallback when offline.
 * Fetches actual road polyline geometry + distanceKm + estimatedMinutes.
 */
export async function fetchOsrmRoute(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  signal?: AbortSignal
): Promise<{
  distanceKm: number;
  estimatedMinutes: number;
  geometry: [number, number][];
  source: 'osrm' | 'haversine';
}> {
  const est = calculateKfsPlacesDistance(from, to);
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal });
    if (res.ok) {
      const data = (await res.json()) as {
        code?: string;
        routes?: Array<{
          distance?: number;
          duration?: number;
          geometry?: { coordinates?: [number, number][] };
        }>;
      };
      const route = data.routes?.[0];
      if (route && typeof route.distance === 'number' && typeof route.duration === 'number') {
        const coords = (route.geometry?.coordinates || []).map(
          ([lng, lat]) => [lat, lng] as [number, number]
        );
        return {
          distanceKm: Math.max(1.2, Math.round((route.distance / 1000) * 10) / 10),
          estimatedMinutes: Math.max(4, Math.round(route.duration / 60) + 2),
          geometry:
            coords.length >= 2
              ? coords
              : [
                  [from.lat, from.lng],
                  [to.lat, to.lng],
                ],
          source: 'osrm',
        };
      }
    }
  } catch {
    // Graceful fallback below
  }

  return {
    ...est,
    geometry: [
      [from.lat, from.lng],
      [to.lat, to.lng],
    ],
    source: 'haversine',
  };
}

/**
 * Strict tiered pricing for Twsila Rider UI:
 * Always guarantees: Motorcycle < Tuk-Tuk < Car
 */
export function calculateTieredInDriveFare(
  distanceKm: number,
  vehicleType: VehicleType,
  options?: {
    serviceType?: ServiceType;
    vehiclePricing?: VehiclePricingConfig;
  }
): number {
  const km = Number.isFinite(distanceKm) && distanceKm > 0 ? distanceKm : 2.5;
  const extraKm = Math.max(0, km - 1.5);
  const roundTo5 = (val: number, minFloor = 15) =>
    Math.max(minFloor, Math.round(val / 5) * 5);

  if (options?.vehiclePricing) {
    const key: PricingVehicleKey =
      options.serviceType === 'delivery' ? 'delivery' : vehicleType;
    const rule = options.vehiclePricing[key];
    if (rule && Number.isFinite(rule.baseFare) && Number.isFinite(rule.perKm)) {
      const base = Math.max(5, Number(rule.baseFare) || 0);
      const perKm = Math.max(0, Number(rule.perKm) || 0);
      return roundTo5(base + extraKm * perKm, Math.round(base));
    }
  }

  const moto = Math.max(15, roundTo5(15 + extraKm * 2.4));
  const toktok = Math.max(moto + 5, roundTo5(20 + extraKm * 3.4));
  const car = Math.max(toktok + 10, roundTo5(30 + extraKm * 4.8));

  if (vehicleType === 'motorcycle') return moto;
  if (vehicleType === 'toktok') return toktok;
  return car;
}
