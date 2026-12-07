from abc import ABC, abstractmethod


class Print(ABC):
    """<<interface>> Print. Các lớp cài đặt (PDF, Excel) sẽ viết ở bước xuất báo cáo."""

    @abstractmethod
    def print(self, obj: object) -> bytes:
        """In đối tượng và trả về nội dung tệp."""