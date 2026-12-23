import moscow from './assets/photos/moscow.jpg'
import spb from './assets/photos/spb.jpg'
import kazan from './assets/photos/kazan.jpg'
import sochi from './assets/photos/sochi.jpg'
import vladivostok from './assets/photos/vladivostok.jpg'
import baikal from './assets/photos/baikal.jpg'
import murmansk from './assets/photos/murmansk.jpg'
import yekaterinburg from './assets/photos/yekaterinburg.jpg'
import kaliningrad from './assets/photos/kaliningrad.jpg'
import irkutsk from './assets/photos/irkutsk.jpg'
import nizhnyNovgorod from './assets/photos/nizhny-novgorod.jpg'
import samara from './assets/photos/samara.jpg'
import rostovOnDon from './assets/photos/rostov-on-don.jpg'
import krasnodar from './assets/photos/krasnodar.jpg'

export type CityPhoto = {
  city: string
  src: string
  author: string
  license: string
  licenseUrl: string
  sourceUrl: string
}

const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/'
const CC_BY_4 = 'https://creativecommons.org/licenses/by/4.0/'
const CC_BY_SA_3 = 'https://creativecommons.org/licenses/by-sa/3.0/'
const CC_BY_SA_4 = 'https://creativecommons.org/licenses/by-sa/4.0/'

export const CITY_PHOTOS: Record<string, CityPhoto> = {
  'Москва': {
    city: 'Москва',
    src: moscow,
    author: 'Alvesgaspar',
    license: 'CC BY-SA 3.0',
    licenseUrl: CC_BY_SA_3,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Moscow_July_2011-16.jpg',
  },
  'Санкт-Петербург': {
    city: 'Санкт-Петербург',
    src: spb,
    author: 'Florstein',
    license: 'CC BY-SA 4.0',
    licenseUrl: CC_BY_SA_4,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Palace_Bridge_SPB_(img2)_Crop.jpg',
  },
  'Казань': {
    city: 'Казань',
    src: kazan,
    author: 'Alexxx1979',
    license: 'CC BY-SA 4.0',
    licenseUrl: CC_BY_SA_4,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Kazan_Kremlin._Qol%C5%9F%C3%A4rif_Mosque_P8111875_2200.jpg',
  },
  'Сочи': {
    city: 'Сочи',
    src: sochi,
    author: 'Trace',
    license: 'CC BY-SA 4.0',
    licenseUrl: CC_BY_SA_4,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Sochi_Marina.jpg',
  },
  'Владивосток': {
    city: 'Владивосток',
    src: vladivostok,
    author: 'Martin Boswell',
    license: 'CC0',
    licenseUrl: CC0,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:100_2066_Eastern_Bosphorus_bridge_and_Russky_Island,_Vladivostok_(22203434566).jpg',
  },
  'Байкал': {
    city: 'Байкал',
    src: baikal,
    author: 'Sergey Pesterev',
    license: 'CC0',
    licenseUrl: CC0,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Panorama_of_Lake_Baikal_(Unsplash).jpg',
  },
  'Мурманск': {
    city: 'Мурманск',
    src: murmansk,
    author: 'kallerna',
    license: 'CC BY-SA 3.0',
    licenseUrl: CC_BY_SA_3,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Murmansk_from_Omni_Hotel_Murmansk_2.jpg',
  },
  'Екатеринбург': {
    city: 'Екатеринбург',
    src: yekaterinburg,
    author: 'Vyacheslav Bukharov',
    license: 'CC BY-SA 4.0',
    licenseUrl: CC_BY_SA_4,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Church_on_the_Blood,_Yekaterinburg_(May_2026)_-_3.jpg',
  },
  'Калининград': {
    city: 'Калининград',
    src: kaliningrad,
    author: 'Amber bracelet',
    license: 'CC BY-SA 4.0',
    licenseUrl: CC_BY_SA_4,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:%D0%9A%D1%91%D0%BD%D0%B8%D0%B3%D1%81%D0%B1%D0%B5%D1%80%D0%B3%D1%81%D0%BA%D0%B8%D0%B9_%D1%81%D0%BE%D0%B1%D0%BE%D1%80_2.jpg',
  },
  'Иркутск': {
    city: 'Иркутск',
    src: irkutsk,
    author: 'Vyacheslav Argenberg',
    license: 'CC BY 4.0',
    licenseUrl: CC_BY_4,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Irkutsk,_Russia.jpg',
  },
  'Нижний Новгород': {
    city: 'Нижний Новгород',
    src: nizhnyNovgorod,
    author: 'AlexTref871',
    license: 'CC BY-SA 4.0',
    licenseUrl: CC_BY_SA_4,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Nizhny_Novgorod_2025-04-29_Minin_and_Pozharsky_square_01.jpg',
  },
  'Самара': {
    city: 'Самара',
    src: samara,
    author: 'Michael live',
    license: 'CC BY-SA 4.0',
    licenseUrl: CC_BY_SA_4,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:%D0%9C%D0%BE%D0%BD%D1%83%D0%BC%D0%B5%D0%BD%D1%82_%D0%A1%D0%BB%D0%B0%D0%B2%D1%8B_%D0%A1%D0%B0%D0%BC%D0%B0%D1%80%D0%B0.jpg',
  },
  'Ростов-на-Дону': {
    city: 'Ростов-на-Дону',
    src: rostovOnDon,
    author: 'pavljenko',
    license: 'CC BY-SA 4.0',
    licenseUrl: CC_BY_SA_4,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Rostov_City_Hall_2021.jpg',
  },
  'Краснодар': {
    city: 'Краснодар',
    src: krasnodar,
    author: 'MikSed',
    license: 'CC BY 4.0',
    licenseUrl: CC_BY_4,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:%D0%A2%D1%80%D0%B8%D1%83%D0%BC%D1%84%D0%B0%D0%BB%D1%8C%D0%BD%D0%B0%D1%8F_%D0%B0%D1%80%D0%BA%D0%B0_%D0%B8_%D0%BF%D0%B0%D0%BC%D1%8F%D1%82%D0%BD%D0%B8%D0%BA_%D0%A1%D0%B2%D1%8F%D1%82%D0%BE%D0%B9_%D0%95%D0%BA%D0%B0%D1%82%D0%B5%D1%80%D0%B8%D0%BD%D0%B5_(1).jpg',
  },
}

export const CITY_PHOTO_LIST = Object.values(CITY_PHOTOS)

export function findCityPhoto(city: string): CityPhoto | null {
  return CITY_PHOTOS[city] ?? null
}

export function photoCredit(photo: CityPhoto): string {
  return `Фото: ${photo.author} · ${photo.license}`
}
