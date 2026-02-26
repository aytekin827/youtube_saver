import os
from PIL import Image

def create_icon(size, filepath):
    # Create a red square image
    img = Image.new('RGB', (size, size), color = (255, 0, 0))
    img.save(filepath)

os.makedirs('d:\\JMJ\\private_works\\youtube_save\\icons', exist_ok=True)
create_icon(16, 'd:\\JMJ\\private_works\\youtube_save\\icons\\icon16.png')
create_icon(48, 'd:\\JMJ\\private_works\\youtube_save\\icons\\icon48.png')
create_icon(128, 'd:\\JMJ\\private_works\\youtube_save\\icons\\icon128.png')
print("Icons created successfully.")
