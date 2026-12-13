// Some social preview crawlers require an absolute image URL. Neither the
// current room nor any invite parameters belong in the artwork address.
export function withPreview(page,origin){
  const image=new URL('/art/strait.webp',origin);
  return page.replace('content="/art/strait.webp"', 'content="'+image.href+'"');
}
