/** Provider-neutral project vocabulary; old project fields remain readable. */
export const AI_MODES=Object.freeze({
 generate:'Создать с нуля',sketch:'Из эскиза',edit:'Редактировать фото',mask:'Точная AI-ретушь',merge:'Объединить фотографии',
 remove:'Удалить объект',background:'Заменить фон',cutout:'Изолировать объект / удалить фон',expand:'Расширить изображение',restore:'Восстановить фото',colorize:'Колоризовать фото',style:'Перенести стиль',tryon:'Виртуальная примерка',text:'Изменить надпись',iterate:'Доработать изображение',detail:'Улучшить детали (генеративно)'});
export const AI_ASPECTS=Object.freeze(['auto','1:1','3:2','2:3','4:3','3:4','4:5','5:4','16:9','9:16','21:9','1:4','4:1','1:8','8:1']);
export const AI_RESOLUTIONS=Object.freeze(['auto','1K','2K','4K','8K']);
export const AI_FORMATS=Object.freeze(['auto','png','jpeg']);
export const AI_TARGET_MODES=Object.freeze(Object.keys(AI_MODES).filter(m=>m!=='generate'&&m!=='merge'));
