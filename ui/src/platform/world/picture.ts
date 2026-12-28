/** The pixels of a picture that has come as text, drawn to a size. */
export async function pixelsOf(source: string, width: number, height: number): Promise<Uint8ClampedArray> {
  const image = new Image()
  image.src = source
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const paper = canvas.getContext('2d', { willReadFrequently: true })
  if (!paper) throw new Error('There is no canvas to read the picture from.')
  // A strike is one pixel: it must not be mixed with the clear ones beside it.
  paper.imageSmoothingEnabled = image.naturalWidth !== width
  paper.drawImage(image, 0, 0, width, height)
  return paper.getImageData(0, 0, width, height).data
}
