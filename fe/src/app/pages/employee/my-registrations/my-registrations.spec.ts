import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { MyRegistrations } from './my-registrations';

describe('MyRegistrations', () => {
  let component: MyRegistrations;
  let fixture: ComponentFixture<MyRegistrations>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MyRegistrations],
      providers: [provideHttpClient(), provideRouter([])],
    }).compileComponents();
    fixture = TestBed.createComponent(MyRegistrations);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
